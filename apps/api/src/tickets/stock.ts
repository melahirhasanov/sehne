import { fold, OFFER_HOURS, splitTotal } from '@sehne/shared';
import { Prisma } from '../generated/prisma/client.js';
import { freeSlots, giveNumbers } from '../signing/slots.js';
import { orderNumber, ticketCode } from './codes.js';
import { saleState } from './sale-state.js';

export type Tx = Prisma.TransactionClient;
type Line = { ticketTypeId: string; quantity: number };
export const WITH_ITEMS = { items: true } satisfies Prisma.OrderInclude;
export type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof WITH_ITEMS }>;

/** Sətirlər həmişə eyni sıra ilə kilidlənir ki, iki sifariş bir-birini gözləyib qalmasın. */
const ordered = (lines: Line[]) => [...lines].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));

/** Yerləri tutur. false qayıdırsa, yer çatmır və tranzaksiya geri alınmalıdır. */
export async function take(tx: Tx, lines: Line[]): Promise<boolean> {
  for (const { ticketTypeId, quantity } of ordered(lines)) {
    const count = await tx.$executeRaw`UPDATE "TicketType" SET "taken" = "taken" + ${quantity} WHERE "id" = ${ticketTypeId}::uuid AND "taken" + ${quantity} <= "quantity"`;
    if (!count) return false;
  }
  return true;
}

/** Yerləri boşaldır və boşalan yeri dərhal növbədəkilərə təklif edir. */
export async function giveBack(tx: Tx, lines: Line[]) {
  for (const { ticketTypeId, quantity } of ordered(lines)) await tx.ticketType.update({ where: { id: ticketTypeId }, data: { taken: { decrement: quantity } } });
  for (const { ticketTypeId } of ordered(lines)) await offerWaitlist(tx, ticketTypeId);
}

export async function lockOrder(tx: Tx, id: string): Promise<OrderWithItems | null> {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return tx.order.findUnique({ where: { id }, include: WITH_ITEMS });
}

export const countOf = (order: OrderWithItems) => order.items.reduce((sum, item) => sum + item.quantity, 0);

/** Ödənilməmiş sifarişi bağlayır: yer və promo kod geri qayıdır. */
export async function closeOrder(tx: Tx, order: OrderWithItems, status: 'EXPIRED' | 'CANCELLED' | 'REJECTED') {
  await tx.order.update({ where: { id: order.id }, data: { status, expiresAt: null } });
  if (order.status === 'PENDING') {
    await giveBack(tx, order.items);
    if (order.slotId) await freeSlots(tx, Array<string>(countOf(order)).fill(order.slotId));
  }
  if (order.promoId) await tx.promoCode.update({ where: { id: order.promoId }, data: { used: { decrement: 1 } } });
}

/** Biletləri yaradır. Çağıran sifarişi əvvəlcədən kilidləməlidir, ona görə bilet iki dəfə yaranmır. */
export async function completeOrder(tx: Tx, order: OrderWithItems, secret: string) {
  const lines = order.items.flatMap((item) => Array.from({ length: item.quantity }, () => item));
  const prices = splitTotal(lines.map((line) => line.price), order.total);
  await tx.ticket.createMany({
    data: lines.map((line, index) => ({
      orderId: order.id,
      eventId: order.eventId,
      ticketTypeId: line.ticketTypeId,
      code: ticketCode(secret),
      holderName: order.buyerName,
      holderEmail: order.buyerEmail,
      searchText: fold(`${order.buyerName} ${order.buyerEmail} ${order.number}`),
      price: prices[index]!,
      slotId: order.slotId,
    })),
  });
  if (order.slotId) {
    const tickets = await tx.ticket.findMany({ where: { orderId: order.id }, select: { id: true }, orderBy: { id: 'asc' } });
    await giveNumbers(tx, order.eventId, order.slotId, tickets.map((ticket) => ticket.id));
  }
  await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date(), expiresAt: null } });
  await mail(tx, 'tickets', order.id);
}

/** Seçilən vaxt dolub: sifariş vaxtsız davam edir. */
export async function dropSlot(tx: Tx, order: OrderWithItems) {
  order.slotId = null;
  await tx.order.update({ where: { id: order.id }, data: { slotId: null } });
}

export type MailKind = 'tickets' | 'review' | 'approved' | 'rejected' | 'offer' | 'transfer' | 'refunded' | 'refund_rejected' | 'late_refund' | 'event_cancelled' | 'near';
export const mail = (tx: Tx, kind: MailKind, orderId: string, data: { ticketId?: string; amount?: number; reason?: string } = {}) => tx.mailJob.create({ data: { kind, orderId, data } });

/** Növbə sırası ilə yer təklif olunur. Sayı boş yerə sığmayan sıradakılara mane olmur. */
export async function offerWaitlist(tx: Tx, ticketTypeId: string) {
  // Eyni növ üçün iki təklif paralel getməsin.
  await tx.$queryRaw`SELECT "id" FROM "TicketType" WHERE "id" = ${ticketTypeId}::uuid FOR UPDATE`;
  const type = await tx.ticketType.findUnique({ where: { id: ticketTypeId }, include: { event: { include: { sales: true } } } });
  if (!type?.active || type.event.deletedAt || !type.event.sales?.waitlist || type.event.sales.mode === 'APPROVAL' || saleState(type, type.event) !== 'on') return;
  let left = type.quantity - type.taken;
  const queue = await tx.waitlistEntry.findMany({ where: { ticketTypeId, status: 'WAITING', quantity: { lte: left } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 200 });
  for (const entry of queue) {
    if (entry.quantity > left || !(await take(tx, [{ ticketTypeId, quantity: entry.quantity }]))) continue;
    left -= entry.quantity;
    const number = orderNumber();
    const amount = type.price * entry.quantity;
    const order = await tx.order.create({
      data: {
        number,
        eventId: type.eventId,
        status: 'PENDING',
        locale: entry.locale,
        buyerName: entry.name,
        buyerEmail: entry.email,
        searchText: fold(`${entry.name} ${entry.email} ${number}`),
        answers: entry.answers!,
        subtotal: amount,
        discount: 0,
        total: amount,
        // Demo olub-olmadığı ödəniş başlayanda bilinir.
        isDemo: false,
        expiresAt: new Date(Math.min(Date.now() + OFFER_HOURS * 3_600_000, type.event.endsAt!.getTime())),
        items: { create: { ticketTypeId, quantity: entry.quantity, price: type.price } },
      },
    });
    await tx.waitlistEntry.update({ where: { id: entry.id }, data: { status: 'OFFERED', orderId: order.id } });
    await mail(tx, 'offer', order.id);
  }
}

/** Tədbir ləğv olunanda: gözləyən sifarişlər bağlanır, növbə silinir, bilet alanlara məktub gedir. */
export async function closeEvent(tx: Tx, eventId: string) {
  await tx.waitlistEntry.deleteMany({ where: { eventId, status: 'WAITING' } });
  const open = await tx.order.findMany({ where: { eventId, status: { in: ['PENDING', 'REVIEW'] } }, select: { id: true }, orderBy: { id: 'asc' } });
  for (const { id } of open) {
    const order = await lockOrder(tx, id);
    if (order && (order.status === 'PENDING' || order.status === 'REVIEW')) await closeOrder(tx, order, 'CANCELLED');
  }
  const paid = await tx.order.findMany({ where: { eventId, status: 'PAID' }, select: { id: true } });
  await tx.mailJob.createMany({ data: paid.map(({ id }) => ({ kind: 'event_cancelled' satisfies MailKind, orderId: id, data: {} })) });
}
