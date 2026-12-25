import { Inject, Injectable } from '@nestjs/common';
import { type AdminSigning, type Locale, type MySigning, NEAR_COUNT, secondsPerPerson, type SigningBoard, type SigningEventRow, type SigningInput, type SigningPerson, type SigningScreen, type SlotOffer, waitMinutes } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { az, text } from '../events/json.js';
import { Prisma, type SigningSlot } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isTicketCode, orderIdOf } from '../tickets/codes.js';
import { MailQueue } from '../tickets/mail-queue.service.js';
import { lockOrder, mail, type Tx } from '../tickets/stock.js';
import { freeSlots, giveNumbers, slotFull, takeSlot } from './slots.js';

const HOUR = 3_600_000;
const QUEUE_ORDER = [{ slot: { startsAt: 'asc' } }, { queueNumber: 'asc' }] satisfies Prisma.TicketOrderByWithRelationInput[];
const PERSON = { slot: true, ticketType: true } satisfies Prisma.TicketInclude;
type PersonRow = Prisma.TicketGetPayload<{ include: typeof PERSON }>;

const time = (slot: SigningSlot) => ({ startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString() });
const bookOf = (row: PersonRow): MySigning['book'] => (!row.ticketType.withBook ? 'none' : row.bookGivenAt ? 'given' : 'waiting');
const person = (row: PersonRow): SigningPerson => ({ ticketId: row.id, number: row.queueNumber!, name: row.holderName, dedication: row.dedication, slot: time(row.slot!), arrived: row.checkedInAt !== null, book: bookOf(row) });

/** Seçilə bilən vaxtlar: bitmiş vaxt çıxmır, dolu vaxt 0 yerlə qalır. */
export const slotOffers = (slots: SigningSlot[], now = new Date()): SlotOffer[] =>
  slots.filter((slot) => slot.endsAt > now).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).map((slot) => ({ id: slot.id, ...time(slot), left: Math.max(0, slot.capacity - slot.taken) }));

/** Növbədə olan biletlər. arrivedOnly: girişdə oxudulmayan çağırılmır. */
const inQueue = (eventId: string, arrivedOnly: boolean): Prisma.TicketWhereInput => ({ eventId, cancelledAt: null, slotId: { not: null }, ...(arrivedOnly && { checkedInAt: { not: null } }) });

@Injectable()
export class SigningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    @Inject(MailQueue) private readonly mails: MailQueue,
    @Inject(LiveService) private readonly live: LiveService,
  ) {}

  /* Admin: vaxtlar */

  async detail(eventId: string): Promise<AdminSigning> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { signing: { include: { slots: { orderBy: { startsAt: 'asc' } } } }, ticketTypes: { where: { active: true } } } });
    if (!event) throw notFound();
    const slots = event.signing?.slots ?? [];
    return {
      enabled: event.signing !== null,
      arrivedOnly: event.signing?.arrivedOnly ?? true,
      slots: slots.map((slot) => ({ id: slot.id, ...time(slot), capacity: slot.capacity })),
      title: az(event.title),
      slug: event.slug,
      startsAt: event.startsAt?.toISOString() ?? null,
      endsAt: event.endsAt?.toISOString() ?? null,
      taken: Object.fromEntries(slots.map((slot) => [slot.id, slot.taken])),
      withoutSlot: await this.prisma.ticket.count({ where: { eventId, cancelledAt: null, slotId: null } }),
      places: event.ticketTypes.reduce((sum, type) => sum + type.quantity, 0),
    };
  }

  async save(actor: Actor, eventId: string, input: SigningInput) {
    const slug = await this.prisma.$transaction(async (tx) => {
      // Tədbir sətri kilidlənir ki, iki admin eyni anda saxlayanda vaxtlar ikiqat yaranmasın.
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "SigningSlot" WHERE "eventId" = ${eventId}::uuid ORDER BY "id" FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { signing: { include: { slots: true } } } });
      if (!event) throw notFound();
      if (!event.startsAt || !event.endsAt) throw fail(409, 'NO_DATE', 'Əvvəlcə tədbirin başlama və bitmə vaxtını yaz');
      const old = new Map((event.signing?.slots ?? []).map((slot) => [slot.id, slot]));
      const wrong: Record<string, string> = {};
      for (const [index, slot] of input.slots.entries()) {
        const row = slot.id ? old.get(slot.id) : undefined;
        if (slot.id && !row) throw fail(409, 'STALE', 'Vaxtlar dəyişib. Səhifəni yenilə');
        const [from, to] = [new Date(slot.startsAt), new Date(slot.endsAt)];
        if (from < event.startsAt || to > event.endsAt) wrong[`slots.${index}.startsAt`] = 'Tədbirin vaxtından kənardadır';
        if (row && slot.capacity < row.taken) wrong[`slots.${index}.capacity`] = `Artıq ${row.taken} nəfər yazılıb`;
        if (row?.taken && (from.getTime() !== row.startsAt.getTime() || to.getTime() !== row.endsAt.getTime())) wrong[`slots.${index}.startsAt`] = `Bu vaxta ${row.taken} nəfər yazılıb, vaxt dəyişmir`;
      }
      if (Object.keys(wrong).length) throw fail(400, 'VALIDATION_FAILED', 'Qırmızı ilə göstərilən vaxtları düzəlt', wrong);
      const kept = new Set(input.slots.map((slot) => slot.id));
      for (const row of old.values()) {
        if (kept.has(row.id)) continue;
        if (row.taken) throw fail(409, 'IN_USE', `Silmək istədiyin vaxta ${row.taken} nəfər yazılıb. Yeni alışı bağlamaq üçün limiti ${row.taken} et`);
        await tx.signingSlot.delete({ where: { id: row.id } });
      }
      await tx.signingDay.upsert({ where: { eventId }, create: { eventId, arrivedOnly: input.arrivedOnly }, update: { arrivedOnly: input.arrivedOnly } });
      await tx.$queryRaw`SELECT "eventId" FROM "SigningDay" WHERE "eventId" = ${eventId}::uuid FOR UPDATE`;

      const { _max } = await tx.ticket.aggregate({ where: { eventId }, _max: { queueNumber: true } });
      const issued = _max.queueNumber !== null;
      const left = [...old.values()].filter((row) => kept.has(row.id));
      // Nömrə verilməyibsə, aralıqlar təzədən düzülür. Verilibsə, yeni vaxt axırıncı nömrədən sonra başlayır.
      let next = issued ? Math.max(_max.queueNumber!, ...left.map((row) => row.firstNumber + row.numbers - 1)) + 1 : 1;
      for (const { id, startsAt, endsAt, capacity } of [...input.slots].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
        const fresh = !issued || !id;
        const numbers = fresh ? { firstNumber: next, numbers: capacity } : {};
        if (fresh) next += capacity;
        const data = { startsAt: new Date(startsAt), endsAt: new Date(endsAt), capacity, ...numbers };
        if (id) await tx.signingSlot.update({ where: { id }, data });
        else await tx.signingSlot.create({ data: { ...data, firstNumber: data.firstNumber!, numbers: data.numbers!, eventId } });
      }
      const brief = (slots: { startsAt: Date | string; endsAt: Date | string; capacity: number }[]) => slots.map((slot) => ({ startsAt: new Date(slot.startsAt).toISOString(), endsAt: new Date(slot.endsAt).toISOString(), capacity: slot.capacity }));
      await this.audit.write({ action: 'signing.updated', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: eventId }, before: { slots: brief([...old.values()]) }, after: { slots: brief(input.slots), arrivedOnly: input.arrivedOnly } }, tx);
      return event.slug;
    });
    this.live.signingChanged(slug);
  }

  async remove(actor: Actor, eventId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SigningSlot" WHERE "eventId" = ${eventId}::uuid ORDER BY "id" FOR UPDATE`;
      const day = await tx.signingDay.findUnique({ where: { eventId }, include: { slots: true } });
      if (!day) throw notFound();
      if (day.slots.some((slot) => slot.taken)) throw fail(409, 'IN_USE', 'İmza vaxtına yazılan var, ona görə rejim söndürülmür');
      await tx.signingDay.delete({ where: { eventId } });
      await this.audit.write({ action: 'signing.removed', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: eventId } }, tx);
    });
  }

  /* İşçi: növbə */

  async list(): Promise<SigningEventRow[]> {
    const events = await this.prisma.event.findMany({ where: { deletedAt: null, status: 'PUBLISHED', signing: { isNot: null }, endsAt: { gte: new Date(Date.now() - 12 * HOUR) } }, include: { venue: true }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 50 });
    const counts = await this.prisma.ticket.groupBy({ by: ['eventId', 'signing'], where: { eventId: { in: events.map((event) => event.id) }, cancelledAt: null, slotId: { not: null } }, _count: true });
    const count = (eventId: string, state: string) => counts.find((row) => row.eventId === eventId && row.signing === state)?._count ?? 0;
    return events.map((event) => ({ id: event.id, title: az(event.title), startsAt: event.startsAt!.toISOString(), endsAt: event.endsAt!.toISOString(), venue: event.venue && az(event.venue.name), waiting: count(event.id, 'WAITING'), done: count(event.id, 'DONE') }));
  }

  async board(eventId: string): Promise<SigningBoard> {
    const { event, ...day } = await this.dayOf({ eventId });
    const queue = inQueue(eventId, day.arrivedOnly);
    const all = inQueue(eventId, false);
    const find = (where: Prisma.TicketWhereInput, orderBy: Prisma.TicketOrderByWithRelationInput[], take: number) => this.prisma.ticket.findMany({ where, include: PERSON, orderBy, take });
    const [now, next, skipped, recent, waiting, everyone, done, withoutSlot] = await Promise.all([
      this.now(eventId, day.paused),
      find({ ...queue, signing: 'WAITING' }, QUEUE_ORDER, 8),
      find({ ...all, signing: 'SKIPPED' }, QUEUE_ORDER, 50),
      find({ ...all, signing: 'DONE' }, [{ signedAt: 'desc' }], 5),
      this.prisma.ticket.count({ where: { ...queue, signing: 'WAITING' } }),
      this.prisma.ticket.count({ where: { ...all, signing: 'WAITING' } }),
      this.prisma.ticket.count({ where: { ...all, signing: 'DONE' } }),
      this.prisma.ticket.count({ where: { eventId, cancelledAt: null, slotId: null } }),
    ]);
    return { id: eventId, slug: event.slug, title: az(event.title), arrivedOnly: day.arrivedOnly, opened: now.opened, paused: now.paused, current: now.current, person: now.row && person(now.row), next: next.map(person), absent: everyone - waiting, waiting, done, skipped: skipped.map(person), recent: recent.map(person), withoutSlot };
  }

  /** Masadakını bitirir (və ya gəlməyibsə, ötürür), sonrakını çağırır. */
  async callNext(eventId: string, { current, skip }: { current: string | null; skip: boolean }): Promise<SigningBoard> {
    await this.change(eventId, async (tx, day) => {
      if (day.paused) throw fail(409, 'PAUSED', 'Növbə fasilədədir. Əvvəlcə davam etdir');
      const row = await tx.ticket.findFirst({ where: { eventId, cancelledAt: null, signing: 'CALLED' } });
      if ((row?.id ?? null) !== current) throw fail(409, 'STALE', 'Növbə artıq irəliləyib. Ekran yeniləndi');
      const now = new Date();
      if (row) await tx.ticket.update({ where: { id: row.id }, data: skip ? { signing: 'SKIPPED' } : { signing: 'DONE', signedAt: now } });
      const queue = { ...inQueue(eventId, day.arrivedOnly), signing: 'WAITING' as const };
      const next = await tx.ticket.findFirst({ where: queue, orderBy: QUEUE_ORDER });
      if (!row && !next) throw fail(409, 'QUEUE_EMPTY', 'Növbədə gözləyən yoxdur');
      if (next) await tx.ticket.update({ where: { id: next.id }, data: { signing: 'CALLED', calledAt: now, signedAt: null } });
      const near = await tx.ticket.findMany({ where: queue, orderBy: QUEUE_ORDER, take: NEAR_COUNT });
      const told = new Set<string>();
      for (const ticket of near.filter((item) => !item.nearSentAt)) {
        await tx.ticket.update({ where: { id: ticket.id }, data: { nearSentAt: now } });
        // Ailə dörd biletlə gəlibsə, bir məktub kifayətdir.
        if (told.has(ticket.holderEmail)) continue;
        told.add(ticket.holderEmail);
        await mail(tx, 'near', ticket.orderId, { ticketId: ticket.id });
      }
    });
    this.mails.poke();
    return this.board(eventId);
  }

  /** Ötürülən gəlib və ya səhvən bitirilib: yenidən növbəyə düşür və öz nömrəsi ilə çağırılır. */
  async bringBack(eventId: string, ticketId: string): Promise<SigningBoard> {
    await this.change(eventId, async (tx) => {
      const { count } = await tx.ticket.updateMany({ where: { id: ticketId, eventId, cancelledAt: null, signing: { in: ['SKIPPED', 'DONE'] } }, data: { signing: 'WAITING', calledAt: null, signedAt: null } });
      if (!count) throw fail(409, 'STALE', 'Bu nömrə artıq növbədədir');
    });
    return this.board(eventId);
  }

  async pause(eventId: string, paused: boolean): Promise<SigningBoard> {
    await this.change(eventId, async (tx) => void (await tx.signingDay.update({ where: { eventId }, data: { paused } })));
    return this.board(eventId);
  }

  async giveBook(eventId: string, ticketId: string, given: boolean): Promise<SigningBoard> {
    await this.change(eventId, async (tx) => {
      const { count } = await tx.ticket.updateMany({ where: { id: ticketId, eventId, cancelledAt: null, ticketType: { withBook: true } }, data: { bookGivenAt: given ? new Date() : null } });
      if (!count) throw notFound();
    });
    return this.board(eventId);
  }

  /* Hamı üçün */

  async screen(slug: string, locale: Locale): Promise<SigningScreen> {
    const { event, ...day } = await this.dayOf({ event: { slug, status: 'PUBLISHED', publishAt: { lte: new Date() } } });
    const [now, next] = await Promise.all([this.now(event.id, day.paused), this.prisma.ticket.findMany({ where: { ...inQueue(event.id, day.arrivedOnly), signing: 'WAITING' }, orderBy: QUEUE_ORDER, take: 5 })]);
    return { opened: now.opened, paused: now.paused, current: now.current, title: text(event.title, locale), startsAt: event.startsAt!.toISOString(), next: next.map((row) => row.queueNumber!) };
  }

  /** Telefondakı canlı növbə. İmza günü deyilsə, null. */
  async mine(code: string): Promise<MySigning | null> {
    const row = isTicketCode(this.env.TICKET_SECRET, code) ? await this.prisma.ticket.findUnique({ where: { code }, include: { ...PERSON, event: { include: { signing: true } } } }) : null;
    if (!row) throw notFound();
    const day = row.event.signing;
    if (!day || row.cancelledAt) return null;
    const now = await this.now(row.eventId, day.paused);
    const base = { slug: row.event.slug, opened: now.opened, paused: now.paused, current: now.current, slot: row.slot && time(row.slot), number: row.queueNumber, state: row.signing, dedication: row.dedication, book: bookOf(row) };
    const needsArrival = day.arrivedOnly && !row.checkedInAt;
    if (!row.slot || row.signing !== 'WAITING') return { ...base, needsArrival, ahead: 0, minutes: null, near: false };
    const [before, recent] = await Promise.all([
      this.prisma.ticket.count({ where: { ...inQueue(row.eventId, day.arrivedOnly), signing: 'WAITING', OR: [{ slot: { startsAt: { lt: row.slot.startsAt } } }, { slotId: row.slotId, queueNumber: { lt: row.queueNumber! } }] } }),
      this.prisma.ticket.findMany({ where: { eventId: row.eventId, signing: 'DONE', calledAt: { not: null }, signedAt: { not: null } }, orderBy: { signedAt: 'desc' }, take: 10, select: { calledAt: true, signedAt: true } }),
    ]);
    const ahead = before + (now.current === null ? 0 : 1);
    const seconds = secondsPerPerson(recent.map((item) => (item.signedAt!.getTime() - item.calledAt!.getTime()) / 1000), { minutes: (row.slot.endsAt.getTime() - row.slot.startsAt.getTime()) / 60_000, capacity: row.slot.capacity });
    // Növbə başlamayıbsa və ya fasilədədirsə, uydurma dəqiqə göstərmirik.
    return { ...base, needsArrival, ahead, minutes: now.opened && !now.paused ? waitMinutes(Math.max(1, ahead), seconds) : null, near: now.opened && !needsArrival && before < NEAR_COUNT };
  }

  async setDedication(code: string, value: string) {
    if (!isTicketCode(this.env.TICKET_SECRET, code)) throw notFound();
    const row = await this.prisma.ticket.findUnique({ where: { code }, include: { event: { include: { signing: true } } } });
    if (!row || row.cancelledAt || !row.event.signing) throw notFound();
    const { count } = await this.prisma.ticket.updateMany({ where: { id: row.id, code, signing: { in: ['WAITING', 'SKIPPED'] } }, data: { dedication: value } });
    if (!count) throw fail(409, 'ALREADY_CALLED', 'Növbən çatıb, adı masadakı əməkdaşa de');
    this.live.signingChanged(row.event.slug);
  }

  /** Alıcı vaxtını dəyişir və ya hələ seçməyibsə, seçir. Əvvəl yeni yer tutulur, sonra köhnəsi açılır. */
  async changeSlot(token: string, slotId: string) {
    const orderId = orderIdOf(this.env.TICKET_SECRET, token);
    if (!orderId) throw notFound();
    const slug = await this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      if (!order) throw notFound();
      const event = await tx.event.findUniqueOrThrow({ where: { id: order.eventId } });
      const slot = await tx.signingSlot.findFirst({ where: { id: slotId, eventId: order.eventId, endsAt: { gt: new Date() } } });
      if (!slot || event.status !== 'PUBLISHED' || !['PENDING', 'REVIEW', 'PAID'].includes(order.status)) throw fail(409, 'SLOT_CLOSED', 'Bu vaxtı artıq seçmək olmur');
      // İki nəfər eyni anda vaxtlarını dəyişsə, bir-birini kilidləməsin.
      await tx.$queryRaw`SELECT "id" FROM "SigningSlot" WHERE "eventId" = ${order.eventId}::uuid ORDER BY "id" FOR UPDATE`;
      if (order.status === 'PAID') {
        const tickets = (await tx.ticket.findMany({ where: { orderId, cancelledAt: null, signing: 'WAITING' }, orderBy: { id: 'asc' } })).filter((item) => item.slotId === null || (!item.transferredAt && !item.checkedInAt));
        const moving = tickets.filter((item) => item.slotId !== slotId);
        if (!tickets.length) throw fail(409, 'SLOT_LOCKED', 'Girişdən keçəndən sonra vaxt dəyişmir');
        if (moving.length) {
          if (!(await takeSlot(tx, slotId, moving.length))) throw slotFull();
          await freeSlots(tx, moving.map((item) => item.slotId));
          const ids = moving.map((item) => item.id);
          await tx.ticket.updateMany({ where: { id: { in: ids } }, data: { slotId, queueNumber: null, nearSentAt: null } });
          await giveNumbers(tx, order.eventId, slotId, ids);
        }
      } else if (order.status === 'PENDING' && order.slotId !== slotId) {
        const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
        if (!(await takeSlot(tx, slotId, quantity))) throw slotFull();
        if (order.slotId) await freeSlots(tx, Array<string>(quantity).fill(order.slotId));
      }
      await tx.order.update({ where: { id: orderId }, data: { slotId } });
      return event.slug;
    });
    this.live.signingChanged(slug);
  }

  private async dayOf(where: Prisma.SigningDayWhereInput) {
    const day = await this.prisma.signingDay.findFirst({ where: { AND: [where, { event: { deletedAt: null, startsAt: { not: null } } }] }, include: { event: true } });
    if (!day) throw notFound();
    return day;
  }

  private async now(eventId: string, paused: boolean) {
    const [row, started] = await Promise.all([
      this.prisma.ticket.findFirst({ where: { eventId, cancelledAt: null, signing: 'CALLED' }, include: PERSON }),
      this.prisma.ticket.findFirst({ where: { eventId, calledAt: { not: null } }, select: { id: true } }),
    ]);
    return { opened: started !== null, paused, current: row?.queueNumber ?? null, row };
  }

  private async change(eventId: string, work: (tx: Tx, day: { paused: boolean; arrivedOnly: boolean }) => Promise<void>) {
    const slug = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "eventId" FROM "SigningDay" WHERE "eventId" = ${eventId}::uuid FOR UPDATE`;
      const day = await tx.signingDay.findUnique({ where: { eventId }, include: { event: true } });
      if (!day || day.event.deletedAt) throw notFound();
      if (day.event.status !== 'PUBLISHED') throw fail(409, 'EVENT_CLOSED', 'Bu tədbir ləğv olunub və ya saytda deyil');
      await work(tx, day);
      return day.event.slug;
    });
    this.live.signingChanged(slug);
  }
}
