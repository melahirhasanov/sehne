import { Inject, Injectable } from '@nestjs/common';
import { type AdminEvent, type AdminEventRow, type AuditAction, EMPTY_TEXT, type EventInput, type EventOptions, type EventState, type Localized, type Paged, publishProblems, TRASH_DAYS } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { az, mediaRow, read, searchText, words } from './json.js';
import { closeEvent } from '../tickets/stock.js';
import { explain, freeSlug } from './slug.js';

const PAGE_SIZE = 20;
const FULL = { cover: true, speakers: { orderBy: { position: 'asc' } }, sessions: { orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] } } satisfies Prisma.EventInclude;
type FullEvent = Prisma.EventGetPayload<{ include: typeof FULL }>;
type Tx = Prisma.TransactionClient;

export const matches = (query: string): Prisma.EventWhereInput[] =>
  words(query).map((word) => ({
    OR: [
      { searchText: { contains: word } },
      { type: { searchText: { contains: word } } },
      { venue: { searchText: { contains: word } } },
      { speakers: { some: { speaker: { visible: true, searchText: { contains: word } } } } },
    ],
  }));

const stateWhere = (state: EventState | undefined, now: Date): Prisma.EventWhereInput => {
  if (state === 'trash') return { deletedAt: { not: null } };
  const live = { deletedAt: null };
  switch (state) {
    case undefined: return live;
    case 'draft': return { ...live, status: 'DRAFT' };
    case 'cancelled': return { ...live, status: 'CANCELLED' };
    case 'scheduled': return { ...live, status: 'PUBLISHED', publishAt: { gt: now } };
    case 'past': return { ...live, status: 'PUBLISHED', publishAt: { lte: now }, endsAt: { lt: now } };
    case 'published': return { ...live, status: 'PUBLISHED', publishAt: { lte: now }, endsAt: { gte: now } };
  }
};

function stateOf(event: { status: string; publishAt: Date | null; endsAt: Date | null; deletedAt: Date | null }): EventState {
  const now = new Date();
  if (event.deletedAt) return 'trash';
  if (event.status === 'DRAFT') return 'draft';
  if (event.status === 'CANCELLED') return 'cancelled';
  if (event.publishAt && event.publishAt > now) return 'scheduled';
  return event.endsAt && event.endsAt < now ? 'past' : 'published';
}

const toInput = (event: FullEvent): EventInput & { slug: string } => ({
  title: read(event.title),
  summary: read(event.summary),
  description: read(event.description),
  refund: read(event.refund),
  typeId: event.typeId,
  format: event.format,
  startsAt: event.startsAt?.toISOString() ?? null,
  endsAt: event.endsAt?.toISOString() ?? null,
  venueId: event.venueId,
  hallId: event.hallId,
  coverId: event.coverId,
  ageLimit: event.ageLimit,
  slug: event.slug,
  guestIds: event.speakers.map((item) => item.speakerId),
  sessions: event.sessions.map((item) => ({ startsAt: item.startsAt.toISOString(), endsAt: item.endsAt?.toISOString() ?? null, title: read<Localized>(item.title), hallId: item.hallId, speakerId: item.speakerId })),
  faq: read(event.faq),
  sponsors: read(event.sponsors),
});

@Injectable()
export class EventsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(query: { q: string; state?: EventState; page: number }): Promise<Paged<AdminEventRow>> {
    const now = new Date();
    if (query.state === 'trash') await this.purge(now);
    const where: Prisma.EventWhereInput = { AND: [stateWhere(query.state, now), ...matches(query.q)] };
    const [rows, total] = await Promise.all([
      this.prisma.event.findMany({ where, include: { type: true, venue: true }, orderBy: [{ startsAt: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }], skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.event.count({ where }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
      items: rows.map((row) => ({
        id: row.id,
        title: az(row.title),
        slug: row.slug,
        type: az(row.type.name),
        state: stateOf(row),
        startsAt: row.startsAt?.toISOString() ?? null,
        publishAt: row.publishAt?.toISOString() ?? null,
        venue: row.venue && az(row.venue.name),
        deletedAt: row.deletedAt?.toISOString() ?? null,
      })),
    };
  }

  async options(): Promise<EventOptions> {
    const [types, venues, guests] = await Promise.all([
      this.prisma.eventType.findMany({ orderBy: [{ position: 'asc' }, { slug: 'asc' }] }),
      this.prisma.venue.findMany({ include: { halls: { orderBy: { position: 'asc' } } }, orderBy: { searchText: 'asc' } }),
      this.prisma.speaker.findMany({ select: { id: true, name: true }, orderBy: { searchText: 'asc' } }),
    ]);
    const named = (row: { id: string; name: Prisma.JsonValue }) => ({ id: row.id, name: az(row.name) });
    return { types: types.map(named), guests: guests.map(named), venues: venues.map((venue) => ({ ...named(venue), halls: venue.halls.map(named) })) };
  }

  async detail(id: string): Promise<AdminEvent> {
    const event = await this.prisma.event.findUnique({ where: { id }, include: FULL });
    if (!event) throw notFound();
    return {
      id: event.id,
      version: event.version,
      state: stateOf(event),
      publishAt: event.publishAt?.toISOString() ?? null,
      everPublished: event.everPublished,
      cancelReason: read(event.cancelReason),
      event: toInput(event),
      cover: event.cover && mediaRow(event.cover),
    };
  }

  async create(actor: Actor, input: { title: Localized; typeId: string }) {
    const slug = await this.slugFor(input.title.az);
    const event = await this.prisma
      .$transaction(async (tx) => {
        const event = await tx.event.create({
          data: { slug, title: input.title, typeId: input.typeId, summary: EMPTY_TEXT, description: EMPTY_TEXT, refund: EMPTY_TEXT, cancelReason: EMPTY_TEXT, faq: [], sponsors: [], searchText: searchText(input.title) },
        });
        await this.record(tx, actor, 'event.created', event.id, undefined, { title: input.title.az });
        return event;
      })
      .catch(explain({ unique: ['title.az', 'Bu adda tədbir indicə yaradıldı, yenidən cəhd et'], reference: 'Bu tip artıq yoxdur, başqasını seç' }));
    return { id: event.id };
  }

  /** Məzmun surətlənir, tarix və dərc vəziyyəti yox. */
  async copy(actor: Actor, id: string) {
    const source = await this.prisma.event.findFirst({ where: { id, deletedAt: null }, include: FULL });
    if (!source) throw notFound();
    const original = read<Localized>(source.title);
    const title: Localized = { ...original, az: `${original.az.slice(0, 130)} (surət)` };
    const slug = await this.slugFor(original.az);
    return this.prisma.$transaction(async (tx) => {
      const { format, summary, description, refund, faq, sponsors, ageLimit, typeId, venueId, hallId, coverId } = source;
      const event = await tx.event.create({
        data: {
          slug, title, format, ageLimit, typeId, venueId, hallId, coverId,
          summary: summary!, description: description!, refund: refund!, faq: faq!, sponsors: sponsors!, cancelReason: EMPTY_TEXT,
          searchText: searchText(title, read(summary)),
          speakers: { create: source.speakers.map(({ speakerId, position }) => ({ speakerId, position })) },
        },
      });
      await this.record(tx, actor, 'event.created', event.id, undefined, { title: title.az });
      return { id: event.id };
    });
  }

  async update(actor: Actor, id: string, version: number, input: EventInput) {
    await this.change(id, async (tx, event) => {
      if (event.version !== version) throw fail(409, 'STALE', 'Bu tədbiri sən redaktə edərkən başqası dəyişib. Səhifəni yenilə, sonra dəyişikliyini yenidən yaz');
      if (event.status !== 'DRAFT') this.requireComplete(input);
      if (input.slug && input.slug !== event.slug && event.everPublished) throw fail(409, 'SLUG_LOCKED', 'Dərc olunmuş tədbirin ünvanı dəyişmir', { slug: 'Dərc olunandan sonra dəyişmir' });
      await this.requireHalls(tx, input);
      const { slug, guestIds, sessions, title, summary, ...rest } = input;
      // Tədbirin vaxtı sürüşəndə imza vaxtları da onunla sürüşür.
      if (event.startsAt && input.startsAt && event.startsAt.getTime() !== Date.parse(input.startsAt)) {
        const seconds = (Date.parse(input.startsAt) - event.startsAt.getTime()) / 1000;
        await tx.$executeRaw`UPDATE "SigningSlot" SET "startsAt" = "startsAt" + make_interval(secs => ${seconds}::float8), "endsAt" = "endsAt" + make_interval(secs => ${seconds}::float8) WHERE "eventId" = ${id}::uuid`;
      }
      await tx.eventSpeaker.deleteMany({ where: { eventId: id } });
      await tx.eventSession.deleteMany({ where: { eventId: id } });
      const saved = await tx.event.update({
        where: { id },
        data: {
          ...rest,
          title,
          summary,
          ...(slug && { slug }),
          version: { increment: 1 },
          searchText: searchText(title, summary),
          speakers: { create: guestIds.map((speakerId, position) => ({ speakerId, position })) },
          sessions: { create: sessions },
        },
        include: FULL,
      });
      const [before, after] = changes(toInput(event), toInput(saved));
      if (Object.keys(after).length) await this.record(tx, actor, 'event.updated', id, before, after);
    }).catch(explain({ unique: ['slug', 'Bu ünvan başqa tədbirdədir'], reference: 'Seçilən qonaq, məkan və ya şəkil artıq yoxdur. Səhifəni yenilə' }));
  }

  async publish(actor: Actor, id: string, at: string | null) {
    await this.change(id, async (tx, event) => {
      const input = toInput(event);
      this.requireComplete(input);
      const publishAt = at ? new Date(at) : new Date();
      if (at && publishAt > event.endsAt!) throw fail(400, 'PUBLISH_TOO_LATE', 'Dərc vaxtı tədbirin bitməsindən əvvəl olmalıdır', { at: 'Tədbir bitəndən sonradır' });
      await tx.event.update({ where: { id }, data: { status: 'PUBLISHED', publishAt, everPublished: true, cancelReason: EMPTY_TEXT, version: { increment: 1 } } });
      await this.record(tx, actor, 'event.published', id, undefined, { publishAt: publishAt.toISOString() });
    });
  }

  async unpublish(actor: Actor, id: string) {
    await this.change(id, async (tx, event) => {
      if (event.status !== 'PUBLISHED') throw fail(409, 'NOT_PUBLISHED', 'Tədbir dərc olunmayıb');
      await tx.event.update({ where: { id }, data: { status: 'DRAFT', publishAt: null, version: { increment: 1 } } });
      await this.record(tx, actor, 'event.unpublished', id);
    });
  }

  /** Ləğv olunan tədbir saytda qalır: linki olan adam səbəbi görməlidir. */
  async cancel(actor: Actor, id: string, reason: Localized) {
    await this.change(id, async (tx, event) => {
      if (event.status !== 'PUBLISHED') throw fail(409, 'NOT_PUBLISHED', 'Yalnız dərc olunmuş tədbir ləğv edilir');
      await tx.event.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason, version: { increment: 1 } } });
      await closeEvent(tx, id);
      await this.record(tx, actor, 'event.cancelled', id, undefined, { reason: reason.az });
    });
  }

  async remove(actor: Actor, id: string) {
    await this.change(id, async (tx, event) => {
      if (event.status !== 'CANCELLED' && (await tx.order.count({ where: { eventId: id, status: { in: ['PAID', 'PENDING', 'REVIEW'] } } }))) {
        throw fail(409, 'HAS_ORDERS', 'Bu tədbirə bilet alınıb. Əvvəlcə tədbiri ləğv et ki, bilet alanlar xəbər tutsun');
      }
      await tx.event.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.record(tx, actor, 'event.deleted', id);
    });
  }

  /** Bərpa olunan tədbir qaralama kimi qayıdır ki, saytda gözlənilmədən görünməsin. */
  async restore(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.event.updateMany({ where: { id, deletedAt: { not: null } }, data: { deletedAt: null, status: 'DRAFT', publishAt: null, version: { increment: 1 } } });
      if (!count) throw notFound();
      await this.record(tx, actor, 'event.restored', id);
    });
  }

  private async purge(now: Date) {
    await this.prisma.event.deleteMany({ where: { orders: { none: {} }, deletedAt: { lt: new Date(now.getTime() - TRASH_DAYS * 86_400_000) } } });
  }

  private slugFor(title: string) {
    return freeSlug(title, 'tedbir', async (slug) => (await this.prisma.event.count({ where: { slug } })) > 0);
  }

  private requireComplete(input: EventInput) {
    const problems = publishProblems(input);
    if (Object.keys(problems).length) throw fail(400, 'NOT_READY', 'Saytda görünmək üçün bu məlumatlar çatmır', problems);
  }

  private async requireHalls(tx: Tx, input: EventInput) {
    const halls = [...new Set([input.hallId, ...input.sessions.map((item) => item.hallId)].filter((item) => item !== null))];
    if (!halls.length) return;
    const own = input.venueId ? await tx.hall.count({ where: { id: { in: halls }, venueId: input.venueId } }) : 0;
    if (own !== halls.length) throw fail(400, 'WRONG_HALL', 'Zal seçilən məkana aid deyil', { hallId: 'Zal bu məkanda deyil' });
  }

  private change<T>(id: string, work: (tx: Tx, event: FullEvent) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id, deletedAt: null }, include: FULL });
      if (!event) throw notFound();
      return work(tx, event);
    });
  }

  private record(tx: Tx, actor: Actor, action: AuditAction, id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'event', id }, before, after }, tx);
  }
}

/** Jurnala yalnız dəyişən sahələr yazılır. */
function changes(before: EventInput, after: EventInput): [Prisma.InputJsonObject, Prisma.InputJsonObject] {
  const keys = (Object.keys(after) as (keyof EventInput)[]).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  const only = (input: EventInput) => Object.fromEntries(keys.map((key) => [key, input[key]])) as Prisma.InputJsonObject;
  return [only(before), only(after)];
}
