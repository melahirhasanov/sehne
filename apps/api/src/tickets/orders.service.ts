import { Inject, Injectable } from '@nestjs/common';
import { createOrderSchema, type EventOffer, fold, HOLD_MINUTES, joinWaitlistSchema, type Locale, type MyOrder, type MyTicket, type OrderView, priceOrder, type Question, type TicketView, transferSchema, wrongAnswers, pick } from '@sehne/shared';
import QRCode from 'qrcode';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { az, read, text } from '../events/json.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { slotOffers, SigningService } from '../signing/signing.service.js';
import { slotFull, takeSlot } from '../signing/slots.js';
import { isTicketCode, orderIdOf, orderNumber, orderToken, ticketCode } from './codes.js';
import { stageOpen } from '../stage/stage-open.js';
import { MailQueue } from './mail-queue.service.js';
import { cancelTickets, PaymentsService } from './payments.service.js';
import { ticketsPdf } from './pdf.js';
import { saleState } from './sale-state.js';
import { closeOrder, completeOrder, lockOrder, mail, take, type Tx } from './stock.js';

const ON_SALE = { sales: true, ticketTypes: { orderBy: [{ position: 'asc' }, { id: 'asc' }] }, venue: true, signing: { include: { slots: true } } } satisfies Prisma.EventInclude;
const FULL = {
  event: { include: { venue: true, sales: true, signing: { include: { slots: true } } } },
  slot: true,
  items: { include: { ticketType: true } },
  payments: { orderBy: { id: 'desc' } },
  tickets: { orderBy: { id: 'asc' }, include: { ticketType: true, refund: true } },
} satisfies Prisma.OrderInclude;
type FullOrder = Prisma.OrderGetPayload<{ include: typeof FULL }>;
type SaleEvent = Prisma.EventGetPayload<{ include: typeof ON_SALE }>;

const soldOut = () => fail(409, 'SOLD_OUT', 'Seçdiyin bilet indicə bitdi. Başqa bilet seç və ya növbəyə yazıl');
const HOUR = 3_600_000;

@Injectable()
export class OrdersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(MailQueue) private readonly mails: MailQueue,
    @Inject(SigningService) private readonly signing: SigningService,
  ) {}

  async offer(slug: string, locale: Locale, invite: string): Promise<EventOffer> {
    const { event, sales } = await this.onSale(slug);
    const invited = invite === sales.inviteCode;
    const hidden = sales.mode === 'INVITE' && !invited;
    return {
      slug: event.slug,
      title: text(event.title, locale),
      startsAt: event.startsAt!.toISOString(),
      endsAt: event.endsAt!.toISOString(),
      venue: event.venue && text(event.venue.name, locale),
      mode: sales.mode,
      invited,
      waitlist: sales.waitlist && sales.mode !== 'APPROVAL',
      refund: text(event.refund, locale),
      refundHours: sales.refundHours,
      demo: this.payments.isDemo,
      questions: hidden ? [] : read<Question[]>(sales.questions).map((item) => ({ ...item, label: pick(item.label, locale), options: item.options.map((option) => pick(option, locale)) })),
      types: hidden
        ? []
        : event.ticketTypes
            .filter((type) => type.active)
            .map((type) => ({
              id: type.id,
              name: text(type.name, locale),
              description: text(type.description, locale),
              price: type.price,
              left: Math.max(0, type.quantity - type.taken),
              min: type.minPerOrder,
              max: type.maxPerOrder,
              state: saleState(type, event),
              salesFrom: type.salesFrom?.toISOString() ?? null,
              withBook: type.withBook,
            })),
      slots: hidden || !event.signing ? null : slotOffers(event.signing.slots),
    };
  }

  async create(slug: string, input: z.output<typeof createOrderSchema>): Promise<{ token: string; url: string | null }> {
    const { event, sales } = await this.onSale(slug);
    this.requireInvite(sales, input.invite);
    const answers = this.answers(sales.questions, input.answers);
    const lines = input.items.map((item) => ({ quantity: item.quantity, type: this.sellable(event, item.typeId, item.quantity) }));
    const items = lines.map(({ type, quantity }) => ({ ticketTypeId: type.id, quantity, price: type.price }));
    // Vaxtı bitmiş bronlar dərhal açılır ki, son yer boş qala-qala "bitib" deməyək.
    if (lines.some(({ type, quantity }) => type.taken + quantity > type.quantity)) {
      await this.expire(event.id);
      const fresh = await this.prisma.ticketType.findMany({ where: { id: { in: items.map((item) => item.ticketTypeId) } } });
      if (lines.some(({ type, quantity }) => fresh.some((row) => row.id === type.id && row.taken + quantity > row.quantity))) throw soldOut();
    }
    const slotId = await this.chosenSlot(event, input.slotId, items.reduce((sum, item) => sum + item.quantity, 0));
    const review = sales.mode === 'APPROVAL';
    const order = await this.prisma.$transaction(async (tx) => {
      // Təsdiqlə qeydiyyatda yer yalnız admin qəbul edəndə tutulur.
      if (!review && !(await take(tx, items))) throw soldOut();
      if (!review && slotId && !(await takeSlot(tx, slotId, items.reduce((sum, item) => sum + item.quantity, 0)))) throw slotFull();
      const promo = input.promo ? await this.usePromo(tx, event.id, input.promo) : null;
      const { subtotal, discount, total } = priceOrder(items, promo);
      const number = orderNumber();
      const order = await tx.order.create({
        data: {
          number,
          eventId: event.id,
          status: review ? 'REVIEW' : 'PENDING',
          locale: input.lang,
          buyerName: input.name,
          buyerEmail: input.email,
          searchText: fold(`${input.name} ${input.email} ${number}`),
          answers,
          subtotal,
          discount,
          total,
          promoId: promo?.id ?? null,
          slotId,
          isDemo: false,
          expiresAt: review ? null : new Date(Date.now() + HOLD_MINUTES * 60_000),
          items: { create: items },
        },
        include: { items: true },
      });
      if (review) await mail(tx, 'review', order.id);
      else if (total === 0) await completeOrder(tx, order, this.env.TICKET_SECRET);
      return order;
    });
    this.mails.poke();
    const url = !review && order.total > 0 ? await this.payments.start(order.id) : null;
    return { token: orderToken(this.env.TICKET_SECRET, order.id), url };
  }

  async checkPromo(slug: string, items: { typeId: string; quantity: number }[], code: string) {
    const { event } = await this.onSale(slug);
    const promo = await this.prisma.promoCode.findFirst({ where: this.promoWhere(event.id, code) });
    if (!promo || (promo.maxUses !== null && promo.used >= promo.maxUses)) throw this.badPromo();
    return priceOrder(items.map((item) => ({ quantity: item.quantity, price: this.sellable(event, item.typeId, 0).price })), promo);
  }

  async joinWaitlist(slug: string, input: z.output<typeof joinWaitlistSchema>) {
    const { event, sales } = await this.onSale(slug);
    this.requireInvite(sales, input.invite);
    const type = this.sellable(event, input.typeId, input.quantity);
    if (!sales.waitlist || sales.mode === 'APPROVAL') throw fail(409, 'NO_WAITLIST', 'Bu tədbirdə növbə yoxdur');
    if (type.taken + input.quantity <= type.quantity) throw fail(409, 'STILL_ON_SALE', 'Bu bilet hələ satışdadır, birbaşa ala bilərsən');
    const { name, email, quantity, lang } = input;
    await this.prisma.waitlistEntry.create({ data: { eventId: event.id, ticketTypeId: type.id, name, email, quantity, locale: lang, answers: this.answers(sales.questions, input.answers) } }).catch((error: unknown) => {
      // Artıq növbədədir. Eyni cavab verilir ki, başqasının e-poçtunu yoxlamaq olmasın.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    });
  }

  async view(token: string, locale: Locale): Promise<OrderView> {
    const order = await this.byToken(token);
    const { event } = order;
    const payment = order.payments[0];
    const until = this.refundUntil(order);
    return {
      number: order.number,
      status: order.status === 'PENDING' && order.expiresAt! <= new Date() ? 'EXPIRED' : order.status,
      name: order.buyerName,
      email: order.buyerEmail,
      event: this.eventRef(event, locale),
      items: order.items.map((item) => ({ name: text(item.ticketType.name, locale), quantity: item.quantity, price: item.price })),
      subtotal: order.subtotal,
      discount: order.discount,
      total: order.total,
      isDemo: order.total > 0 && (order.isDemo || (order.status === 'PENDING' && this.payments.isDemo)),
      expiresAt: order.expiresAt?.toISOString() ?? null,
      paidAt: order.paidAt?.toISOString() ?? null,
      payment: payment ? { status: payment.status, card: payment.card, failure: payment.failure, reference: payment.ref.slice(0, 12) } : null,
      canRefund: order.status === 'PAID' && until !== null && until > new Date(),
      refundUntil: event.status === 'CANCELLED' ? null : (until?.toISOString() ?? null),
      tickets: order.tickets.map((ticket) => ({
        id: ticket.id,
        code: ticket.transferredAt || ticket.cancelledAt ? null : ticket.code,
        type: text(ticket.ticketType.name, locale),
        holder: ticket.holderName,
        price: ticket.price,
        transferred: ticket.transferredAt !== null,
        checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
        cancelled: ticket.cancelledAt !== null,
        refund: ticket.refund?.status ?? null,
        number: ticket.queueNumber,
        dedication: ticket.dedication,
        withBook: ticket.ticketType.withBook,
      })),
      signing: event.signing && { slot: order.slot && { id: order.slot.id, startsAt: order.slot.startsAt.toISOString(), endsAt: order.slot.endsAt.toISOString() }, options: this.slotOptions(order) },
    };
  }

  async pay(token: string) {
    return { url: await this.payments.start(this.idOf(token)) };
  }

  /** Alıcı ödənişdən vaz keçir: yer dərhal açılır. */
  async cancel(token: string) {
    const id = this.idOf(token);
    await this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (!order) throw notFound();
      if (order.status !== 'PENDING' && order.status !== 'REVIEW') throw fail(409, 'ORDER_CLOSED', 'Bu sifariş artıq bağlanıb');
      await closeOrder(tx, order, 'CANCELLED');
    });
    this.mails.poke();
  }

  /** Pulsuz bilet dərhal ləğv olunur, ödənişli üçün adminə sorğu düşür. */
  async requestRefund(token: string, ticketIds: string[], reason: string): Promise<{ status: 'cancelled' | 'requested' }> {
    const full = await this.byToken(token);
    const status = await this.prisma.$transaction(async (tx) => {
      const order = (await lockOrder(tx, full.id))!;
      const tickets = await tx.ticket.findMany({ where: { orderId: order.id, id: { in: ticketIds }, transferredAt: null, cancelledAt: null, checkedInAt: null }, include: { refund: true } });
      if (order.status !== 'PAID' || tickets.length !== ticketIds.length || tickets.some((item) => item.refund && item.refund.status !== 'REJECTED')) throw fail(409, 'NOT_REFUNDABLE', 'Seçilən biletlərdən biri artıq qaytarıla bilməz');
      const amount = tickets.reduce((sum, item) => sum + item.price, 0);
      if (amount === 0) {
        if (full.event.startsAt! <= new Date() && full.event.status !== 'CANCELLED') throw fail(409, 'NOT_REFUNDABLE', 'Tədbir artıq başlayıb');
        await cancelTickets(tx, order.id, tickets);
        return 'cancelled' as const;
      }
      const until = this.refundUntil(full);
      if (!until || until <= new Date()) throw fail(409, 'REFUND_TOO_LATE', 'Geri qaytarma vaxtı bitib');
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId: order.id, status: 'SUCCEEDED' }, orderBy: { settledAt: 'asc' } });
      const refund = await tx.refund.create({ data: { orderId: order.id, paymentId: payment.id, amount, status: 'REQUESTED', reason, isDemo: payment.isDemo } });
      await tx.ticket.updateMany({ where: { id: { in: ticketIds } }, data: { refundId: refund.id } });
      return 'requested' as const;
    });
    this.mails.poke();
    return { status };
  }

  /** Kod dəyişir: köhnə QR artıq işləmir, yenisini yalnız yeni sahibi alır. */
  async transfer(token: string, { ticketId, name, email }: z.output<typeof transferSchema>) {
    const { id, number, event } = await this.byToken(token);
    if (event.status === 'CANCELLED' || event.startsAt! <= new Date()) throw fail(409, 'NOT_TRANSFERABLE', 'Tədbir başlayandan və ya ləğv olunandan sonra bilet ötürülmür');
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.ticket.updateMany({
        where: { id: ticketId, orderId: id, transferredAt: null, cancelledAt: null, checkedInAt: null, OR: [{ refundId: null }, { refund: { status: 'REJECTED' } }] },
        data: { holderName: name, holderEmail: email, searchText: fold(`${name} ${email} ${number}`), code: ticketCode(this.env.TICKET_SECRET), transferredAt: new Date(), dedication: '', nearSentAt: null },
      });
      if (!count) throw fail(409, 'NOT_TRANSFERABLE', 'Bu bilet artıq ötürülə bilməz');
      await mail(tx, 'transfer', id, { ticketId });
    });
    this.mails.poke();
  }

  async ticket(code: string, locale: Locale): Promise<TicketView> {
    const row = await this.ticketByCode(code);
    const { event } = row;
    return {
      event: { ...this.eventRef(event, locale), address: event.venue && text(event.venue.address, locale), hall: event.hall && text(event.hall.name, locale) },
      type: text(row.ticketType.name, locale),
      note: text(row.ticketType.description, locale),
      holder: row.holderName,
      order: row.order.number,
      isDemo: row.order.isDemo,
      cancelled: row.cancelledAt !== null,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      qr: `data:image/svg+xml;base64,${Buffer.from(await QRCode.toString(row.code, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })).toString('base64')}`,
      signing: await this.signing.mine(code),
      room: row.cancelledAt === null && event.meeting !== null,
      live: stageOpen(event) && (event.live?.questionsOpen === true || event.polls.length > 0),
      certificate: row.certificate && !row.certificate.revokedAt ? row.certificate.code : null,
    };
  }

  async pdf(code: string, locale: Locale): Promise<Buffer> {
    const row = await this.ticketByCode(code);
    if (row.cancelledAt) throw notFound();
    const { event } = row;
    return ticketsPdf([{ code: row.code, event: text(event.title, locale), startsAt: event.startsAt!, place: event.venue ? `${text(event.venue.name, locale)}, ${text(event.venue.address, locale)}` : '', type: text(row.ticketType.name, locale), holder: row.holderName, order: row.order.number, isDemo: row.order.isDemo, slot: row.slot, locale }]);
  }

  /** Hesabsız alınan biletlər e-poçta görə tapılır, ona görə e-poçt təsdiqlənmiş olmalıdır. */
  async mine(actor: Actor): Promise<{ orders: MyOrder[]; tickets: MyTicket[] }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!user.emailVerifiedAt) return { orders: [], tickets: [] };
    const [orders, tickets] = await Promise.all([
      this.prisma.order.findMany({ where: { buyerEmail: user.email }, include: { event: true, items: true }, orderBy: { id: 'desc' }, take: 50 }),
      this.prisma.ticket.findMany({ where: { holderEmail: user.email, cancelledAt: null, event: { endsAt: { gte: new Date() }, status: { not: 'CANCELLED' } } }, include: { event: true, ticketType: true }, orderBy: { event: { startsAt: 'asc' } }, take: 100 }),
    ]);
    return {
      orders: orders.map((row) => ({ token: orderToken(this.env.TICKET_SECRET, row.id), number: row.number, status: row.status, event: az(row.event.title), startsAt: row.event.startsAt!.toISOString(), tickets: row.items.reduce((sum, item) => sum + item.quantity, 0) })),
      tickets: tickets.map((row) => ({ code: row.code, event: az(row.event.title), startsAt: row.event.startsAt!.toISOString(), type: az(row.ticketType.name), holder: row.holderName })),
    };
  }

  /** 10 dəqiqəsi bitən bronları açır. Bankın cavabı yolda itibsə, əvvəl ondan soruşur. */
  async expire(eventId?: string) {
    const rows = await this.prisma.order.findMany({ where: { status: 'PENDING', expiresAt: { lte: new Date() }, eventId }, select: { id: true }, orderBy: { expiresAt: 'asc' }, take: 200 });
    for (const { id } of rows) {
      await this.payments.reconcile(id);
      await this.prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, id);
        if (order?.status === 'PENDING' && order.expiresAt! <= new Date()) await closeOrder(tx, order, 'EXPIRED');
      });
    }
  }

  private async onSale(slug: string) {
    const now = new Date();
    const event = await this.prisma.event.findFirst({ where: { slug, deletedAt: null, status: 'PUBLISHED', publishAt: { lte: now }, startsAt: { not: null }, endsAt: { gt: now } }, include: ON_SALE });
    if (!event?.sales) throw notFound();
    return { event, sales: event.sales };
  }

  /** İmza günündə vaxt seçmək məcburidir. Dolu görünən vaxtda bitmiş bron ola bilər, ona görə əvvəl onlar açılır. */
  private async chosenSlot(event: SaleEvent, slotId: string | null, quantity: number): Promise<string | null> {
    if (!event.signing) return null;
    const slot = event.signing.slots.find((item) => item.id === slotId && item.endsAt > new Date());
    if (!slot) throw fail(400, 'VALIDATION_FAILED', 'İmza vaxtını seç', { slotId: 'İmza vaxtını seç' });
    if (slot.taken + quantity > slot.capacity) {
      await this.expire(event.id);
      const fresh = await this.prisma.signingSlot.findUnique({ where: { id: slot.id } });
      if (!fresh || fresh.taken + quantity > fresh.capacity) throw slotFull();
    }
    return slot.id;
  }

  /** Vaxtını dəyişə bilməyənə boş siyahı gedir. */
  private slotOptions(order: FullOrder) {
    const { event } = order;
    if (!event.signing || event.status !== 'PUBLISHED' || !['PENDING', 'REVIEW', 'PAID'].includes(order.status)) return [];
    const movable = order.status !== 'PAID' || order.tickets.some((ticket) => !ticket.cancelledAt && ticket.signing === 'WAITING' && (!ticket.slotId || (!ticket.transferredAt && !ticket.checkedInAt)));
    return movable ? slotOffers(event.signing.slots) : [];
  }

  private requireInvite(sales: { mode: string; inviteCode: string }, invite: string) {
    if (sales.mode === 'INVITE' && invite !== sales.inviteCode) throw fail(403, 'INVITE_ONLY', 'Bu tədbirə yalnız dəvət linki ilə yazılmaq olur');
  }

  private sellable(event: SaleEvent, typeId: string, quantity: number) {
    const type = event.ticketTypes.find((item) => item.id === typeId && item.active);
    if (!type || ['soon', 'ended'].includes(saleState(type, event))) throw fail(409, 'NOT_ON_SALE', 'Bu bilet hazırda satışda deyil');
    if (quantity && (quantity < type.minPerOrder || quantity > type.maxPerOrder)) throw fail(400, 'WRONG_QUANTITY', `Bu biletdən ${type.minPerOrder}-${type.maxPerOrder} ədəd almaq olar`);
    return type;
  }

  private answers(questions: Prisma.JsonValue, given: Record<string, string>) {
    const list = read<Question[]>(questions);
    const wrong = wrongAnswers(list, given);
    if (wrong.length) throw fail(400, 'VALIDATION_FAILED', 'Sualları cavabla', Object.fromEntries(wrong.map((id) => [`answers.${id}`, 'Bu suala cavab lazımdır'])));
    return list
      .filter((question) => given[question.id])
      .map((question) => {
        const answer = given[question.id]!;
        return { label: question.label.az, answer: question.kind === 'CHOICE' ? question.options[Number(answer)]!.az : question.kind === 'YES_NO' ? (answer === 'yes' ? 'Bəli' : 'Xeyr') : answer };
      });
  }

  private promoWhere(eventId: string, code: string): Prisma.PromoCodeWhereInput {
    return { code, active: true, AND: [{ OR: [{ eventId: null }, { eventId }] }, { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }] };
  }
  private badPromo = () => fail(400, 'BAD_PROMO', 'Bu promo kod işləmir', { promo: 'Bu promo kod işləmir' });

  private async usePromo(tx: Tx, eventId: string, code: string) {
    const promo = await tx.promoCode.findFirst({ where: this.promoWhere(eventId, code) });
    const used = promo && (await tx.$executeRaw`UPDATE "PromoCode" SET "used" = "used" + 1 WHERE "id" = ${promo.id}::uuid AND ("maxUses" IS NULL OR "used" < "maxUses")`);
    if (!promo || !used) throw this.badPromo();
    return promo;
  }

  /** Ləğv olunan tədbirdə pul hər vaxt geri istənilir. */
  private refundUntil({ event }: FullOrder): Date | null {
    if (event.status === 'CANCELLED') return new Date(8.64e15);
    const hours = event.sales?.refundHours ?? null;
    return hours === null ? null : new Date(event.startsAt!.getTime() - hours * HOUR);
  }

  private eventRef(event: Omit<FullOrder['event'], 'signing'>, locale: Locale): OrderView['event'] {
    return { slug: event.slug, title: text(event.title, locale), startsAt: event.startsAt!.toISOString(), endsAt: event.endsAt!.toISOString(), venue: event.venue && text(event.venue.name, locale), format: event.format, cancelled: event.status === 'CANCELLED' };
  }

  private idOf(token: string) {
    const id = orderIdOf(this.env.TICKET_SECRET, token);
    if (!id) throw notFound();
    return id;
  }
  private async byToken(token: string) {
    const order = await this.prisma.order.findUnique({ where: { id: this.idOf(token) }, include: FULL });
    if (!order) throw notFound();
    return order;
  }
  private async ticketByCode(code: string) {
    const row = isTicketCode(this.env.TICKET_SECRET, code) ? await this.prisma.ticket.findUnique({ where: { code }, include: { ticketType: true, order: true, slot: true, certificate: true, event: { include: { venue: true, hall: true, sales: true, live: true, meeting: { select: { id: true } }, polls: { where: { status: 'OPEN' }, select: { id: true }, take: 1 } } } } }) : null;
    if (!row) throw notFound();
    return row;
  }
}
