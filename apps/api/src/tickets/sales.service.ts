import { Inject, Injectable } from '@nestjs/common';
import { type AdminPromo, type AdminSales, type AuditAction, type Paged, type PromoInput, type SalesInput } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { az, read, words } from '../events/json.js';
import { explain } from '../events/slug.js';
import type { Prisma, TicketType } from '../generated/prisma/client.js';
import { toTrash } from '../site/trash.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { inviteCode } from './codes.js';
import { MailQueue } from './mail-queue.service.js';
import { offerWaitlist, type Tx } from './stock.js';

const PAGE_SIZE = 20;
const EMPTY: SalesInput = { mode: 'OPEN', waitlist: true, refundHours: 24, questions: [], types: [] };
const WITH = { sales: true, hall: true, ticketTypes: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } } satisfies Prisma.EventInclude;

const typeInput = (row: TicketType): SalesInput['types'][number] => ({
  id: row.id,
  name: read(row.name),
  description: read(row.description),
  price: row.price,
  quantity: row.quantity,
  minPerOrder: row.minPerOrder,
  maxPerOrder: row.maxPerOrder,
  salesFrom: row.salesFrom?.toISOString() ?? null,
  salesTo: row.salesTo?.toISOString() ?? null,
  active: row.active,
  withBook: row.withBook,
});

/** Admin: bilet növləri, satış qaydası, növbə və promo kodlar. */
@Injectable()
export class SalesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    @Inject(MailQueue) private readonly mails: MailQueue,
  ) {}

  async detail(eventId: string): Promise<AdminSales> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { ...WITH, signing: true, waitlist: { where: { status: 'WAITING' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { ticketType: true }, take: 500 } } });
    if (!event) throw notFound();
    const sold = await this.prisma.ticket.groupBy({ by: ['ticketTypeId'], where: { eventId, cancelledAt: null }, _count: true });
    const { sales } = event;
    return {
      ...EMPTY,
      ...(sales && { mode: sales.mode, waitlist: sales.waitlist, refundHours: sales.refundHours, questions: read<SalesInput['questions']>(sales.questions) }),
      types: event.ticketTypes.map(typeInput),
      eventId,
      signing: event.signing !== null,
      title: az(event.title),
      slug: event.slug,
      inviteUrl: sales ? `${this.env.WEB_ORIGIN}/tedbirler/${event.slug}/qeydiyyat?devet=${sales.inviteCode}` : '',
      hallCapacity: event.hall?.capacity ?? null,
      taken: Object.fromEntries(event.ticketTypes.map((row) => [row.id, row.taken])),
      sold: Object.fromEntries(sold.map((row) => [row.ticketTypeId, row._count])),
      waiting: event.waitlist.map((row) => ({ id: row.id, name: row.name, email: row.email, type: az(row.ticketType.name), quantity: row.quantity, createdAt: row.createdAt.toISOString() })),
    };
  }

  async save(actor: Actor, eventId: string, input: SalesInput) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TicketType" WHERE "eventId" = ${eventId}::uuid ORDER BY "id" FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, deletedAt: null }, include: WITH });
      if (!event) throw notFound();
      const known = new Map(event.ticketTypes.map((row) => [row.id, row]));
      for (const [index, type] of input.types.entries()) {
        const row = type.id ? known.get(type.id) : undefined;
        if (type.id && !row) throw fail(409, 'STALE', 'Bilet növləri dəyişib. Səhifəni yenilə');
        if (row && type.quantity < row.taken) throw fail(400, 'VALIDATION_FAILED', 'Bilet sayı satılandan az ola bilməz', { [`types.${index}.quantity`]: `Artıq ${row.taken} yer tutulub` });
      }
      const kept = new Set(input.types.map((type) => type.id));
      for (const row of event.ticketTypes) {
        if (kept.has(row.id)) continue;
        if ((await tx.orderItem.count({ where: { ticketTypeId: row.id } })) + (await tx.waitlistEntry.count({ where: { ticketTypeId: row.id } }))) throw fail(409, 'IN_USE', `"${az(row.name)}" biletinə sifariş var, silinmir. Satışdan çıxarmaq üçün söndür`);
        await tx.ticketType.delete({ where: { id: row.id } });
      }
      const { mode, waitlist, refundHours, questions } = input;
      await tx.eventSales.upsert({ where: { eventId }, create: { eventId, mode, waitlist, refundHours, questions, inviteCode: inviteCode() }, update: { mode, waitlist, refundHours, questions } });
      for (const [position, { id, ...data }] of input.types.entries()) {
        if (id) await tx.ticketType.update({ where: { id }, data: { ...data, position } });
        else await tx.ticketType.create({ data: { ...data, position, eventId } });
      }
      const before = { ...EMPTY, ...(event.sales && { mode: event.sales.mode, waitlist: event.sales.waitlist, refundHours: event.sales.refundHours, questions: event.sales.questions }), types: event.ticketTypes.map(typeInput) };
      const keys = (Object.keys(EMPTY) as (keyof SalesInput)[]).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(input[key]));
      const only = (value: object) => Object.fromEntries(keys.map((key) => [key, (value as Record<string, unknown>)[key]])) as Prisma.InputJsonObject;
      if (keys.length || !event.sales) await this.record(tx, actor, 'ticket.sales_updated', eventId, only(before), only(input));
      // Say artırılıbsa, yeni yerlər əvvəl növbədəkilərə təklif olunur.
      for (const row of event.ticketTypes) if (kept.has(row.id)) await offerWaitlist(tx, row.id);
    });
    this.mails.poke();
  }

  async renewInvite(actor: Actor, eventId: string) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.eventSales.updateMany({ where: { eventId, event: { deletedAt: null } }, data: { inviteCode: inviteCode() } });
      if (!count) throw notFound();
      await this.record(tx, actor, 'ticket.invite_renewed', eventId);
    });
  }

  async removeWaiting(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const entry = await tx.waitlistEntry.findFirst({ where: { id, status: 'WAITING' } });
      if (!entry) throw notFound();
      await tx.waitlistEntry.delete({ where: { id } });
      await this.record(tx, actor, 'waitlist.removed', entry.eventId, { email: entry.email, quantity: entry.quantity });
    });
  }

  async promos(query: { q: string; eventId?: string; page: number }): Promise<Paged<AdminPromo>> {
    const where: Prisma.PromoCodeWhereInput = { eventId: query.eventId, AND: words(query.q).map((word) => ({ OR: [{ code: { contains: word, mode: 'insensitive' as const } }, { event: { searchText: { contains: word } } }] })) };
    const [rows, total] = await Promise.all([this.prisma.promoCode.findMany({ where, include: { event: true }, orderBy: { id: 'desc' }, skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }), this.prisma.promoCode.count({ where })]);
    return { total, page: query.page, pageSize: PAGE_SIZE, items: rows.map(({ event, endsAt, ...row }) => ({ ...row, endsAt: endsAt?.toISOString() ?? null, event: event && az(event.title) })) };
  }

  async createPromo(actor: Actor, input: PromoInput) {
    return this.prisma
      .$transaction(async (tx) => {
        const { id } = await tx.promoCode.create({ data: input });
        await this.recordPromo(tx, actor, 'promo.created', id, undefined, input);
        return { id };
      })
      .catch(this.explain);
  }

  async updatePromo(actor: Actor, id: string, input: PromoInput) {
    await this.prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "PromoCode" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const old = await tx.promoCode.findUnique({ where: { id } });
        if (!old) throw notFound();
        if (input.maxUses !== null && input.maxUses < old.used) throw fail(400, 'VALIDATION_FAILED', 'Limit istifadə sayından az ola bilməz', { maxUses: `Artıq ${old.used} dəfə işlənib` });
        await tx.promoCode.update({ where: { id }, data: input });
        const { code, eventId, kind, value, maxUses, endsAt, active } = old;
        await this.recordPromo(tx, actor, 'promo.updated', id, { code, eventId, kind, value, maxUses, endsAt: endsAt?.toISOString() ?? null, active }, input);
      })
      .catch(this.explain);
  }

  async removePromo(actor: Actor, id: string) {
    await this.prisma
      .$transaction(async (tx) => {
        const old = await tx.promoCode.findUnique({ where: { id } });
        if (!old) throw notFound();
        await toTrash(tx, actor, old.code, { type: 'promo', row: old });
        await tx.promoCode.delete({ where: { id } });
        await this.recordPromo(tx, actor, 'promo.deleted', id, { code: old.code });
      })
      .catch(this.explain);
  }

  private explain = explain({ unique: ['code', 'Bu kod artıq var'], reference: 'Bu kodla sifariş var, silinmir. Söndürə bilərsən' });
  private record(tx: Tx, actor: Actor, action: AuditAction, id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'event', id }, before, after }, tx);
  }
  private recordPromo(tx: Tx, actor: Actor, action: AuditAction, id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'promo', id }, before, after }, tx);
  }
}
