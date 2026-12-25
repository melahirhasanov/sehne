import { Inject, Injectable } from '@nestjs/common';
import { type DemoPayment, type DemoScenario, type Locale } from '@sehne/shared';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { text } from '../events/json.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { orderToken, paymentRef } from './codes.js';
import { MailQueue } from './mail-queue.service.js';
import { DemoCardProvider, PAYMENT_PROVIDER, type PaymentProvider, type PaymentResult } from './payment-provider.js';
import { freeSlots, takeSlot } from '../signing/slots.js';
import { completeOrder, countOf, dropSlot, giveBack, lockOrder, mail, type OrderWithItems, take, type Tx } from './stock.js';

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(MailQueue) private readonly mails: MailQueue,
  ) {}

  get isDemo() {
    return this.provider.isDemo;
  }

  /** Ödəniş ünvanını verir. null: ödəniləsi heç nə yoxdur, bilet dərhal yaranıb. */
  async start(orderId: string): Promise<string | null> {
    const payment = await this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      if (!order) throw notFound();
      if (order.status === 'PAID') return null;
      if (order.status !== 'PENDING' || order.expiresAt! <= new Date()) throw fail(409, 'ORDER_CLOSED', 'Yerin saxlanma vaxtı bitib, bileti yenidən seç');
      if (order.total === 0) {
        await completeOrder(tx, order, this.env.TICKET_SECRET);
        return null;
      }
      await tx.order.update({ where: { id: orderId }, data: { isDemo: this.provider.isDemo } });
      const open = await tx.payment.findFirst({ where: { orderId, status: 'PENDING' } });
      const row = open ?? (await tx.payment.create({ data: { orderId, provider: this.provider.name, ref: paymentRef(), amount: order.total, isDemo: this.provider.isDemo } }));
      return { ...row, locale: order.locale as Locale };
    });
    this.mails.poke();
    if (!payment) return null;
    if (payment.url) return payment.url;
    const { url } = await this.provider.create(payment);
    await this.prisma.payment.update({ where: { id: payment.id }, data: { url } });
    return url;
  }

  /** Kurs haqqı. Biletlə eyni provayder, eyni callback. */
  async startInvoice(invoiceId: string): Promise<string> {
    const payment = await this.prisma.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, invoiceId);
      if (!invoice) throw notFound();
      if (invoice.paidAt || invoice.cancelledAt) throw fail(409, 'INVOICE_CLOSED', 'Bu hesab artıq bağlanıb');
      const open = await tx.payment.findFirst({ where: { invoiceId, status: 'PENDING', provider: this.provider.name } });
      return open ?? tx.payment.create({ data: { invoiceId, provider: this.provider.name, ref: paymentRef(), amount: invoice.amount, isDemo: this.provider.isDemo } });
    });
    if (payment.url) return payment.url;
    const { url } = await this.provider.create({ ...payment, locale: 'az' });
    await this.prisma.payment.update({ where: { id: payment.id }, data: { url } });
    return url;
  }

  /** Ödənişi təsdiqləyən yeganə yol: imzası yoxlanan server cavabı. */
  async receive(raw: Buffer, signature: string) {
    await this.settle(this.provider.verifyCallback(raw, signature));
  }

  /** Vaxtı bitən sifarişi bağlamazdan əvvəl banka baxırıq: callback yolda itibsə, ödənilmiş bilet batmasın. */
  async reconcile(orderId: string) {
    for (const { ref } of await this.prisma.payment.findMany({ where: { orderId, status: 'PENDING', url: { not: null } } })) {
      const result = await this.provider.status(ref);
      if (result.status !== 'PENDING') await this.settle(result);
    }
  }

  private async settle(result: PaymentResult) {
    const refundId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "ref" = ${result.ref} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { ref: result.ref } });
      if (!payment) throw notFound();
      // Eyni cavab ikinci dəfə gəlib: heç nə dəyişmir, ikinci bilet yaranmır.
      if (payment.status === 'SUCCEEDED' || (payment.status === 'FAILED' && result.status === 'FAILED')) return null;
      if (result.amount !== payment.amount) throw fail(400, 'WRONG_AMOUNT', 'Məbləğ sifarişlə uyğun gəlmir');
      await tx.payment.update({ where: { id: payment.id }, data: { status: result.status, card: result.card, failure: result.failure, settledAt: new Date() } });
      if (result.status === 'FAILED') return null;

      if (payment.invoiceId) {
        const invoice = (await lockInvoice(tx, payment.invoiceId))!;
        if (!invoice.paidAt && !invoice.cancelledAt) {
          await tx.invoice.update({ where: { id: invoice.id }, data: { paidAt: new Date() } });
          return null;
        }
        // Bu arada nağd ödənilib və ya hesab ləğv olunub: ikinci pul qayıdır.
        return (await tx.refund.create({ data: { paymentId: payment.id, amount: payment.amount, status: 'REQUESTED', reason: 'Hesab artıq bağlanıb', isDemo: payment.isDemo } })).id;
      }
      const order = (await lockOrder(tx, payment.orderId!))!;
      const event = await tx.event.findUniqueOrThrow({ where: { id: order.eventId } });
      const late = ['EXPIRED', 'CANCELLED'].includes(order.status) && event.status === 'PUBLISHED' && !event.deletedAt;
      if (order.status === 'PENDING' || (late && (await this.retake(tx, order)))) {
        await completeOrder(tx, order, this.env.TICKET_SECRET);
        return null;
      }
      // Yer qalmayıb və ya sifariş artıq başqa ödənişlə bağlanıb: pul bütövlükdə qayıdır.
      const refund = await tx.refund.create({ data: { orderId: order.id, paymentId: payment.id, amount: payment.amount, status: 'REQUESTED', reason: 'Ödəniş gec gəldi', isDemo: payment.isDemo } });
      return refund.id;
    });
    if (refundId) await this.refund(refundId);
    this.mails.poke();
  }

  /** Bir neçə növdən biri çatmasa, götürülənlər geri qaytarılır. */
  private async retake(tx: Tx, order: OrderWithItems) {
    const done = [];
    for (const item of order.items) {
      if (await take(tx, [item])) done.push(item);
      else {
        await giveBack(tx, done);
        return false;
      }
    }
    // İmza vaxtı bu arada dolubsa, bilet yenə də verilir, alıcı başqa vaxt seçir.
    if (order.slotId && !(await takeSlot(tx, order.slotId, countOf(order)))) await dropSlot(tx, order);
    return true;
  }

  /** Pulu qaytarır. Yarıda qalıbsa, təkrar çağırmaq olar: provayder refundId-yə görə ikinci dəfə qaytarmır. */
  async refund(id: string): Promise<'PROCESSING' | 'SUCCEEDED' | 'FAILED'> {
    const { count } = await this.prisma.refund.updateMany({ where: { id, status: { in: ['REQUESTED', 'PROCESSING', 'FAILED'] } }, data: { status: 'PROCESSING' } });
    if (!count) throw fail(409, 'REFUND_CLOSED', 'Bu sorğuya artıq baxılıb');
    const refund = await this.prisma.refund.findUniqueOrThrow({ where: { id }, include: { payment: true } });
    const status = await this.provider.refund({ ref: refund.payment.ref, refundId: id, amount: refund.amount });
    if (status === 'PROCESSING') return status;
    await this.prisma.$transaction(async (tx) => {
      const order = refund.orderId ? (await lockOrder(tx, refund.orderId))! : null;
      const done = await tx.refund.updateMany({ where: { id, status: 'PROCESSING' }, data: { status, settledAt: new Date() } });
      if (!done.count || status === 'FAILED' || !order) return;
      const tickets = await tx.ticket.findMany({ where: { refundId: id, cancelledAt: null } });
      await cancelTickets(tx, order.id, tickets);
      await mail(tx, order.status === 'PAID' && tickets.length ? 'refunded' : 'late_refund', order.id, { amount: refund.amount });
    });
    this.mails.poke();
    return status;
  }

  async demoView(ref: string, locale: Locale): Promise<DemoPayment> {
    const payment = this.provider.isDemo && (await this.prisma.payment.findUnique({ where: { ref }, include: { order: { include: { event: true } }, invoice: { include: { group: { include: { course: true } } } } } }));
    if (!payment) throw notFound();
    const { order, invoice } = payment;
    if (invoice) return { amount: payment.amount, event: `${invoice.group.course.name}, ${invoice.group.name}, ${invoice.period}`, status: payment.status, order: '', expiresAt: null };
    if (!order) throw notFound();
    return { amount: payment.amount, event: text(order.event.title, locale), status: payment.status, order: orderToken(this.env.TICKET_SECRET, order.id), expiresAt: order.status === 'PENDING' ? order.expiresAt!.toISOString() : null };
  }

  /** Demo bankın "Ödə" düyməsi. Nəticə real provayderdəki kimi imzalı cavabla gəlir. */
  async demoSubmit(ref: string, scenario: DemoScenario) {
    const payment = await this.prisma.payment.findUnique({ where: { ref }, include: { order: true, invoice: true } });
    if (!payment || !(this.provider instanceof DemoCardProvider)) throw notFound();
    if (payment.status === 'PENDING') {
      if (payment.invoice && (payment.invoice.paidAt || payment.invoice.cancelledAt)) throw fail(409, 'INVOICE_CLOSED', 'Bu hesab artıq bağlanıb');
      if (payment.order && (payment.order.status !== 'PENDING' || payment.order.expiresAt! <= new Date())) throw fail(409, 'ORDER_CLOSED', 'Yerin saxlanma vaxtı bitib, bileti yenidən seç');
      const { raw, signature } = this.provider.respond(ref, payment.amount, scenario);
      await this.receive(raw, signature);
    }
    const { status, failure } = await this.prisma.payment.findUniqueOrThrow({ where: { ref } });
    return { status, failure };
  }
}

export async function lockInvoice(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return tx.invoice.findUnique({ where: { id } });
}

/** Biletləri ləğv edir, yerləri açır. Heç bilet qalmasa, sifariş bağlanır. */
export async function cancelTickets(tx: Tx, orderId: string, tickets: { id: string; ticketTypeId: string; slotId: string | null }[]) {
  if (!tickets.length) return;
  await tx.ticket.updateMany({ where: { id: { in: tickets.map((item) => item.id) } }, data: { cancelledAt: new Date(), queueNumber: null } });
  const counts = new Map<string, number>();
  for (const { ticketTypeId } of tickets) counts.set(ticketTypeId, (counts.get(ticketTypeId) ?? 0) + 1);
  if (!(await tx.ticket.count({ where: { orderId, cancelledAt: null } }))) await tx.order.update({ where: { id: orderId }, data: { status: 'REFUNDED' } });
  await giveBack(tx, [...counts].map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity })));
  await freeSlots(tx, tickets.map((ticket) => ticket.slotId));
}
