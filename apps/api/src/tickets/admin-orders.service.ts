import { Inject, Injectable } from '@nestjs/common';
import { type AdminOrder, type AdminOrders, type AuditAction, type OrderStatus, REVIEWED_HOURS } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { az, read, words } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailQueue } from './mail-queue.service.js';
import { cancelTickets, PaymentsService } from './payments.service.js';
import { takeSlot } from '../signing/slots.js';
import { closeOrder, completeOrder, countOf, dropSlot, lockOrder, mail, take, type Tx } from './stock.js';

const PAGE_SIZE = 25;
const FULL = { event: true, promo: true, items: { include: { ticketType: true } }, payments: { orderBy: { id: 'asc' } }, refunds: { orderBy: { id: 'asc' }, include: { _count: { select: { tickets: true } } } }, tickets: { orderBy: { id: 'asc' }, include: { ticketType: true, refund: true } } } satisfies Prisma.OrderInclude;

@Injectable()
export class AdminOrdersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(MailQueue) private readonly mails: MailQueue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(query: { q: string; eventId?: string; status?: OrderStatus; refund?: 'requested'; page: number }): Promise<AdminOrders> {
    const where: Prisma.OrderWhereInput = {
      eventId: query.eventId,
      status: query.status,
      // Bank rədd edibsə, o da adminin baxmalı olduğu işdir.
      ...(query.refund && { refunds: { some: { status: { in: ['REQUESTED', 'FAILED', 'PROCESSING'] } } } }),
      AND: words(query.q).map((word) => ({ OR: [{ searchText: { contains: word } }, { tickets: { some: { searchText: { contains: word } } } }] })),
    };
    const [rows, total, paid, refunded] = await Promise.all([
      this.prisma.order.findMany({ where, include: { event: true, items: true, refunds: { where: { status: { in: ['REQUESTED', 'FAILED', 'PROCESSING'] } } } }, orderBy: { id: 'desc' }, skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.order.count({ where }),
      this.prisma.payment.groupBy({ by: ['isDemo'], where: { status: 'SUCCEEDED', order: where }, _sum: { amount: true } }),
      this.prisma.refund.groupBy({ by: ['isDemo'], where: { status: 'SUCCEEDED', order: where }, _sum: { amount: true } }),
    ]);
    const money = (isDemo: boolean) => ({ paid: paid.find((row) => row.isDemo === isDemo)?._sum.amount ?? 0, refunded: refunded.find((row) => row.isDemo === isDemo)?._sum.amount ?? 0 });
    return {
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
      money: { real: money(false), demo: money(true) },
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        name: row.buyerName,
        email: row.buyerEmail,
        event: az(row.event.title),
        total: row.total,
        isDemo: row.isDemo,
        tickets: row.items.reduce((sum, item) => sum + item.quantity, 0),
        refundRequested: row.refunds.length > 0,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async detail(id: string): Promise<AdminOrder> {
    const row = await this.prisma.order.findUnique({ where: { id }, include: FULL });
    if (!row) throw notFound();
    return {
      id,
      number: row.number,
      status: row.status,
      name: row.buyerName,
      email: row.buyerEmail,
      event: { id: row.eventId, title: az(row.event.title), startsAt: row.event.startsAt?.toISOString() ?? null, cancelled: row.event.status === 'CANCELLED' },
      items: row.items.map((item) => ({ name: az(item.ticketType.name), quantity: item.quantity, price: item.price })),
      subtotal: row.subtotal,
      discount: row.discount,
      promo: row.promo?.code ?? null,
      total: row.total,
      isDemo: row.isDemo,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt?.toISOString() ?? null,
      answers: read(row.answers),
      payments: row.payments.map((item) => ({ reference: item.ref.slice(0, 12), amount: item.amount, status: item.status, failure: item.failure, createdAt: item.createdAt.toISOString() })),
      refunds: row.refunds.map((item) => ({ id: item.id, amount: item.amount, status: item.status, reason: item.reason, tickets: item._count.tickets, createdAt: item.createdAt.toISOString() })),
      tickets: row.tickets.map((item) => ({ id: item.id, type: az(item.ticketType.name), holder: item.holderName, email: item.holderEmail, price: item.price, cancelled: item.cancelledAt !== null, checkedInAt: item.checkedInAt?.toISOString() ?? null, refund: item.refund?.status ?? null })),
    };
  }

  /** Yer məhz indi tutulur. Pulsuzdursa, bilet dərhal gedir. */
  async approve(actor: Actor, id: string) {
    await this.change(id, async (tx, order) => {
      if (order.status !== 'REVIEW') throw fail(409, 'NOT_IN_REVIEW', 'Bu müraciətə artıq baxılıb');
      const event = await tx.event.findUniqueOrThrow({ where: { id: order.eventId } });
      if (event.status !== 'PUBLISHED' || event.deletedAt || event.endsAt! <= new Date()) throw fail(409, 'EVENT_CLOSED', 'Tədbir bitib və ya saytda deyil');
      if (!(await take(tx, order.items))) throw fail(409, 'SOLD_OUT', 'Bu qədər boş yer yoxdur. Əvvəlcə bilet sayını artır');
      if (order.slotId && !(await takeSlot(tx, order.slotId, countOf(order)))) await dropSlot(tx, order);
      if (order.total === 0) await completeOrder(tx, order, this.env.TICKET_SECRET);
      else {
        await tx.order.update({ where: { id }, data: { status: 'PENDING', expiresAt: new Date(Math.min(Date.now() + REVIEWED_HOURS * 3_600_000, event.endsAt!.getTime())) } });
        await mail(tx, 'approved', id);
      }
      await this.record(tx, actor, 'order.approved', id);
    });
  }

  async reject(actor: Actor, id: string, reason: string) {
    await this.change(id, async (tx, order) => {
      if (order.status !== 'REVIEW') throw fail(409, 'NOT_IN_REVIEW', 'Bu müraciətə artıq baxılıb');
      await closeOrder(tx, order, 'REJECTED');
      await mail(tx, 'rejected', id, { reason });
      await this.record(tx, actor, 'order.rejected', id, { reason });
    });
  }

  async resend(actor: Actor, id: string) {
    await this.change(id, async (tx, order) => {
      if (order.status !== 'PAID') throw fail(409, 'NO_TICKETS', 'Bu sifarişdə işlək bilet yoxdur');
      await mail(tx, 'tickets', id);
      const moved = await tx.ticket.findMany({ where: { orderId: id, transferredAt: { not: null }, cancelledAt: null } });
      for (const ticket of moved) await mail(tx, 'transfer', id, { ticketId: ticket.id });
      await this.record(tx, actor, 'order.resent', id);
    });
  }

  /** Alıcı istəmədən qaytarma. Son tarix admini saxlamır, amma istifadə olunan bilet qaytarılmır. */
  async refund(actor: Actor, id: string, ticketIds: string[], reason: string) {
    const refundId = await this.change(id, async (tx, order) => {
      const tickets = await tx.ticket.findMany({ where: { orderId: id, id: { in: ticketIds }, cancelledAt: null, checkedInAt: null }, include: { refund: true } });
      if (order.status !== 'PAID' || tickets.length !== ticketIds.length || tickets.some((item) => item.refund && item.refund.status !== 'REJECTED')) throw fail(409, 'NOT_REFUNDABLE', 'Seçilən biletlərdən biri ləğv olunub, istifadə olunub və ya sorğudadır');
      const amount = tickets.reduce((sum, item) => sum + item.price, 0);
      await this.record(tx, actor, 'order.refunded', id, { amount, tickets: tickets.length, reason });
      if (amount === 0) {
        await cancelTickets(tx, id, tickets);
        return null;
      }
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId: id, status: 'SUCCEEDED' }, orderBy: { settledAt: 'asc' } });
      const refund = await tx.refund.create({ data: { orderId: id, paymentId: payment.id, amount, status: 'REQUESTED', reason, isDemo: payment.isDemo } });
      await tx.ticket.updateMany({ where: { id: { in: ticketIds } }, data: { refundId: refund.id } });
      return refund.id;
    });
    if (refundId) await this.payOut(refundId);
  }

  async acceptRefund(actor: Actor, refundId: string) {
    const { orderId } = await this.refundRow(refundId);
    await this.change(orderId, async (tx) => {
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { tickets: true } });
      if (!['REQUESTED', 'FAILED', 'PROCESSING'].includes(refund.status)) throw fail(409, 'REFUND_CLOSED', 'Bu sorğuya artıq baxılıb');
      if (refund.tickets.some((item) => item.checkedInAt)) throw fail(409, 'TICKET_USED', 'Bu biletlə artıq giriş edilib. Sorğunu rədd et');
      if (refund.status === 'REQUESTED') await this.record(tx, actor, 'order.refunded', orderId, { amount: refund.amount, tickets: refund.tickets.length });
    });
    await this.payOut(refundId);
  }

  async rejectRefund(actor: Actor, refundId: string, reason: string) {
    const { orderId } = await this.refundRow(refundId);
    await this.change(orderId, async (tx) => {
      const { count } = await tx.refund.updateMany({ where: { id: refundId, status: 'REQUESTED' }, data: { status: 'REJECTED', settledAt: new Date() } });
      if (!count) throw fail(409, 'REFUND_CLOSED', 'Bu sorğuya artıq baxılıb');
      await mail(tx, 'refund_rejected', orderId, { reason });
      await this.record(tx, actor, 'order.refund_rejected', orderId, { reason });
    });
  }

  private async payOut(refundId: string) {
    if ((await this.payments.refund(refundId)) === 'FAILED') throw fail(502, 'REFUND_FAILED', 'Bank pulu qaytarmadı. Bilet işlək qalır, bir az sonra yenidən yoxla');
  }

  private async refundRow(id: string) {
    const refund = await this.prisma.refund.findUnique({ where: { id } });
    // Kurs haqqının qaytarılması buradan keçmir.
    if (!refund?.orderId) throw notFound();
    return { ...refund, orderId: refund.orderId };
  }

  private async change<T>(id: string, work: (tx: Tx, order: NonNullable<Awaited<ReturnType<typeof lockOrder>>>) => Promise<T>): Promise<T> {
    const result = await this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (!order) throw notFound();
      return work(tx, order);
    });
    this.mails.poke();
    return result;
  }
  private record(tx: Tx, actor: Actor, action: AuditAction, id: string, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'order', id }, after }, tx);
  }
}
