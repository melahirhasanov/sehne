import { Inject, Injectable } from '@nestjs/common';
import { type EventCard, type EventFormat, type EventPageData, type EventTypeRef, type GuestCard, type GuestPageData, type Locale, type Localized, type Paged, pick, type SitemapEntry } from '@sehne/shared';
import { notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { matches } from './events.service.js';
import { toIcs } from './ics.js';
import { stageOpen } from '../stage/stage-open.js';
import { saleSummary } from '../tickets/sale-state.js';
import { image, read, text, translatedIn, words } from './json.js';

const GUEST_PAGE = 24;
const SHOWN_GUESTS = { where: { speaker: { visible: true } }, orderBy: { position: 'asc' }, include: { speaker: { include: { photo: true } } } } as const;
const CARD = { sales: true, ticketTypes: true, type: true, venue: true, cover: true, speakers: SHOWN_GUESTS } satisfies Prisma.EventInclude;
const PAGE = { ...CARD, hall: true, archive: true, live: true, meeting: { select: { id: true } }, polls: { where: { status: 'OPEN' }, select: { id: true }, take: 1 }, sessions: { orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], include: { hall: true, speaker: true } } } satisfies Prisma.EventInclude;
type CardRow = Prisma.EventGetPayload<{ include: typeof CARD }>;
type GuestRow = Prisma.SpeakerGetPayload<{ include: { photo: true } }>;

/** Saytda görünən tədbir. Bütün açıq sorğular bundan keçir: qaralama, gələcək dərc və səbət heç yerdən sızmır. */
export const visible = (now = new Date()): Prisma.EventWhereInput => ({ deletedAt: null, status: { in: ['PUBLISHED', 'CANCELLED'] }, publishAt: { lte: now }, startsAt: { not: null }, endsAt: { not: null } });

/** Arxivi açıq olan bitmiş tədbir. Ləğv olunan tədbirin arxivi olmur. */
export const archived = (now = new Date()): Prisma.EventWhereInput => ({ AND: [visible(now), { status: 'PUBLISHED', endsAt: { lt: now }, archive: { is: { visible: true } } }] });

const guestCard = (row: GuestRow, locale: Locale): GuestCard => ({ slug: row.slug, name: text(row.name, locale), role: text(row.role, locale), photo: image(row.photo, locale) });
const card = (row: CardRow, locale: Locale): EventCard => ({
  slug: row.slug,
  title: text(row.title, locale),
  summary: text(row.summary, locale),
  type: { slug: row.type.slug, name: text(row.type.name, locale) },
  format: row.format,
  startsAt: row.startsAt!.toISOString(),
  endsAt: row.endsAt!.toISOString(),
  venue: row.venue && text(row.venue.name, locale),
  guests: row.speakers.map((item) => text(item.speaker.name, locale)),
  cover: image(row.cover, locale),
  cancelled: row.status === 'CANCELLED',
  sale: saleSummary(row),
});

/** Bakıda yay vaxtı yoxdur, fərq həmişə 4 saatdır. */
const dayStart = (day: string) => new Date(`${day}T00:00:00+04:00`);
const nextDay = (day: string) => new Date(dayStart(day).getTime() + 86_400_000);

@Injectable()
export class CatalogService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async events(query: { lang: Locale; q: string; type?: string; format?: EventFormat; from?: string; to?: string; when: 'upcoming' | 'past'; page: number; size: number }): Promise<Paged<EventCard>> {
    const now = new Date();
    const dates: Prisma.EventWhereInput =
      query.from || query.to
        ? { ...(query.from && { endsAt: { gte: dayStart(query.from) } }), ...(query.to && { startsAt: { lt: nextDay(query.to) } }) }
        : { endsAt: query.when === 'past' ? { lt: now } : { gte: now } };
    // HYBRID həm zalda, həm onlayndır, ona görə hər iki seçimdə çıxır.
    const format: Prisma.EventWhereInput = query.format ? { format: query.format === 'HYBRID' ? 'HYBRID' : { in: [query.format, 'HYBRID'] } } : {};
    const where: Prisma.EventWhereInput = { AND: [visible(now), dates, format, query.type ? { type: { slug: query.type } } : {}, ...matches(query.q)] };
    const order = query.when === 'past' && !query.from && !query.to ? 'desc' : 'asc';
    const [rows, total] = await Promise.all([
      this.prisma.event.findMany({ where, include: CARD, orderBy: [{ startsAt: order }, { id: order }], skip: (query.page - 1) * query.size, take: query.size }),
      this.prisma.event.count({ where }),
    ]);
    return { items: rows.map((row) => card(row, query.lang)), total, page: query.page, pageSize: query.size };
  }

  async event(slug: string, locale: Locale): Promise<EventPageData> {
    const row = await this.prisma.event.findFirst({ where: { AND: [visible(), { slug }] }, include: PAGE });
    if (!row) throw notFound();
    const shown = new Set(row.speakers.map((item) => item.speakerId));
    const similar = await this.prisma.event.findMany({
      where: { AND: [visible(), { id: { not: row.id }, status: 'PUBLISHED', endsAt: { gte: new Date() } }, { OR: [{ typeId: row.typeId }, { speakers: { some: { speakerId: { in: [...shown] } } } }] }] },
      include: CARD,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 3,
    });
    return {
      ...card(row, locale),
      description: text(row.description, locale),
      refund: text(row.refund, locale),
      ageLimit: row.ageLimit,
      cancelReason: row.status === 'CANCELLED' ? text(row.cancelReason, locale) : '',
      venue: row.venue && { name: text(row.venue.name, locale), address: text(row.venue.address, locale), hall: row.hall && text(row.hall.name, locale), lat: row.venue.lat, lng: row.venue.lng },
      guests: row.speakers.map((item) => guestCard(item.speaker, locale)),
      sessions: row.sessions.map((item) => ({
        startsAt: item.startsAt.toISOString(),
        endsAt: item.endsAt?.toISOString() ?? null,
        title: text(item.title, locale),
        hall: item.hall && text(item.hall.name, locale),
        guest: item.speaker?.visible ? text(item.speaker.name, locale) : null,
      })),
      faq: read<{ question: Localized; answer: Localized }[]>(row.faq).map((item) => ({ question: pick(item.question, locale), answer: pick(item.answer, locale) })),
      sponsors: read(row.sponsors),
      similar: similar.map((item) => card(item, locale)),
      live: stageOpen(row) && (row.live?.questionsOpen === true || row.polls.length > 0),
      online: row.meeting !== null,
      archived: row.status === 'PUBLISHED' && row.endsAt! < new Date() && row.archive?.visible === true,
      updatedAt: row.updatedAt.toISOString(),
      locales: translatedIn(row.title, row.summary, row.description),
    };
  }

  async calendar(slug: string, locale: Locale): Promise<string> {
    const row = await this.prisma.event.findFirst({ where: { AND: [visible(), { slug }] }, include: { venue: true } });
    if (!row) throw notFound();
    return toIcs({
      id: row.id,
      title: text(row.title, locale),
      summary: text(row.summary, locale),
      location: row.venue ? `${text(row.venue.name, locale)}, ${text(row.venue.address, locale)}` : '',
      url: `${this.env.WEB_ORIGIN}${locale === 'az' ? '' : `/${locale}`}/tedbirler/${row.slug}`,
      startsAt: row.startsAt!,
      endsAt: row.endsAt!,
      updatedAt: row.updatedAt,
      version: row.version,
      cancelled: row.status === 'CANCELLED',
    });
  }

  /** Filtrdə yalnız saytda tədbiri olan tiplər görünür. */
  async types(locale: Locale): Promise<EventTypeRef[]> {
    const rows = await this.prisma.eventType.findMany({ where: { events: { some: visible() } }, orderBy: [{ position: 'asc' }, { slug: 'asc' }] });
    return rows.map((row) => ({ slug: row.slug, name: text(row.name, locale) }));
  }

  async guests(query: { lang: Locale; q: string; page: number }): Promise<Paged<GuestCard>> {
    const where: Prisma.SpeakerWhereInput = { visible: true, AND: words(query.q).map((word) => ({ searchText: { contains: word } })) };
    const [rows, total] = await Promise.all([
      this.prisma.speaker.findMany({ where, include: { photo: true }, orderBy: [{ searchText: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * GUEST_PAGE, take: GUEST_PAGE }),
      this.prisma.speaker.count({ where }),
    ]);
    return { items: rows.map((row) => guestCard(row, query.lang)), total, page: query.page, pageSize: GUEST_PAGE };
  }

  async guest(slug: string, locale: Locale): Promise<GuestPageData> {
    const row = await this.prisma.speaker.findFirst({ where: { slug, visible: true }, include: { photo: true } });
    if (!row) throw notFound();
    const now = new Date();
    const own = (dates: Prisma.EventWhereInput, order: 'asc' | 'desc') =>
      this.prisma.event.findMany({ where: { AND: [visible(now), dates, { speakers: { some: { speakerId: row.id } } }] }, include: CARD, orderBy: { startsAt: order }, take: 20 });
    const [upcoming, past] = await Promise.all([own({ endsAt: { gte: now } }, 'asc'), own({ endsAt: { lt: now } }, 'desc')]);
    return { ...guestCard(row, locale), bio: text(row.bio, locale), links: read(row.links), upcoming: upcoming.map((item) => card(item, locale)), past: past.map((item) => card(item, locale)), locales: translatedIn(row.name, row.bio) };
  }

  async sitemap(): Promise<{ events: SitemapEntry[]; guests: SitemapEntry[]; archive: SitemapEntry[] }> {
    const [events, guests, archive] = await Promise.all([
      this.prisma.event.findMany({ where: visible(), select: { slug: true, updatedAt: true, title: true, summary: true, description: true }, orderBy: { startsAt: 'desc' }, take: 20_000 }),
      this.prisma.speaker.findMany({ where: { visible: true }, select: { slug: true, updatedAt: true, name: true, bio: true }, take: 20_000 }),
      this.prisma.event.findMany({ where: archived(), select: { slug: true, title: true, archive: true }, orderBy: { startsAt: 'desc' }, take: 20_000 }),
    ]);
    return {
      events: events.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString(), locales: translatedIn(row.title, row.summary, row.description) })),
      guests: guests.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString(), locales: translatedIn(row.name, row.bio) })),
      archive: archive.map((row) => ({ slug: row.slug, updatedAt: row.archive!.updatedAt.toISOString(), locales: translatedIn(row.title, row.archive!.text) })),
    };
  }
}
