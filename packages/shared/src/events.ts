import { z } from 'zod';
import type { PersonRef } from './account.js';
import type { SaleSummary } from './tickets.js';
import { DEFAULT_LOCALE, type Locale, LOCALES, type Localized, localized, localizedRequired } from './locale.js';

export const EVENT_FORMATS = ['LIVE', 'ONLINE', 'HYBRID'] as const;
export type EventFormat = (typeof EVENT_FORMATS)[number];
/** scheduled: dərc olunub, amma vaxtı hələ gəlməyib. */
export const EVENT_STATES = ['draft', 'scheduled', 'published', 'cancelled', 'past', 'trash'] as const;
export type EventState = (typeof EVENT_STATES)[number];
export const TRASH_DAYS = 30;
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

const slug = z.string().trim().max(80, 'Ünvan 80 simvoldan qısa olmalıdır').regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Yalnız kiçik latın hərfləri, rəqəm və tire: imza-gunu');
const id = z.uuid();
const optionalId = id.nullable().default(null);
const instant = z.iso.datetime({ offset: true, error: 'Tarix və vaxtı seç' });
const link = z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Linki tam yaz, məsələn https://sayt.az' })]).default('');
const page = z.coerce.number().int().min(1).max(100_000).default(1);
const search = z.string().trim().max(100).default('');

const session = z
  .object({ startsAt: instant, endsAt: instant.nullable().default(null), title: localizedRequired(160, 'Proqram hissəsinin adını yaz'), hallId: optionalId, speakerId: optionalId })
  .refine((item) => !item.endsAt || new Date(item.endsAt) > new Date(item.startsAt), { path: ['endsAt'], message: 'Bitmə vaxtı başlamadan sonra olmalıdır' });

const eventFields = z.object({
  title: localizedRequired(140, 'Tədbirin adını yaz'),
  summary: localized(240),
  description: localized(8000),
  refund: localized(2000),
  typeId: id,
  format: z.enum(EVENT_FORMATS),
  startsAt: instant.nullable(),
  endsAt: instant.nullable(),
  venueId: optionalId,
  hallId: optionalId,
  coverId: optionalId,
  ageLimit: z.number().int().min(1, 'Yaş həddi 1-21 arasıdır').max(21, 'Yaş həddi 1-21 arasıdır').nullable().default(null),
  slug: slug.optional(),
  guestIds: z.array(id).max(30).transform((list) => [...new Set(list)]),
  sessions: z.array(session).max(100),
  faq: z.array(z.object({ question: localizedRequired(200, 'Sualı yaz'), answer: localizedRequired(1500, 'Cavabı yaz') })).max(30),
  sponsors: z.array(z.object({ name: z.string().trim().min(1, 'Sponsorun adını yaz').max(100), url: link })).max(30),
});
export const eventInputSchema = eventFields.refine((item) => !item.startsAt || !item.endsAt || new Date(item.endsAt) > new Date(item.startsAt), { path: ['endsAt'], message: 'Bitmə vaxtı başlamadan sonra olmalıdır' });
export type EventInput = z.infer<typeof eventInputSchema>;
export const createEventSchema = z.object({ title: eventFields.shape.title, typeId: id });
export const updateEventSchema = z.object({ version: z.number().int().min(0), event: eventInputSchema });
export const publishSchema = z.object({ at: instant.nullable().default(null) });
export const cancelSchema = z.object({ reason: localizedRequired(500, 'Səbəbi yaz, iştirakçılar bunu görəcək') });

/** Dərc üçün çatmayanlar. Qaralama yarımçıq qala bilər, saytdakı tədbir yox. */
export function publishProblems(event: Pick<EventInput, 'summary' | 'description' | 'startsAt' | 'endsAt' | 'format' | 'venueId'>): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!event.summary.az) problems['summary.az'] = 'Qısa təsviri yaz';
  if (!event.description.az) problems['description.az'] = 'Tədbir haqqında mətni yaz';
  if (!event.startsAt) problems.startsAt = 'Başlama vaxtını seç';
  if (!event.endsAt) problems.endsAt = 'Bitmə vaxtını seç';
  if (event.format !== 'ONLINE' && !event.venueId) problems.venueId = 'Məkanı seç';
  return problems;
}

export const guestInputSchema = z.object({
  name: localizedRequired(100, 'Qonağın adını yaz'),
  role: localized(120),
  bio: localized(5000),
  photoId: optionalId,
  links: z.array(z.object({ label: z.string().trim().min(1, 'Linkin adını yaz').max(40), url: link.refine((url) => url !== '', 'Linki yaz') })).max(10),
  visible: z.boolean(),
  slug: slug.optional(),
});
export type GuestInput = z.infer<typeof guestInputSchema>;
export const guestPrivateSchema = z.object({
  contract: z.string().trim().max(3000),
  /** qəpik */
  fee: z.number().int().min(0, 'Qonorar mənfi ola bilməz').max(1_000_000_000).nullable(),
  technical: z.string().trim().max(3000),
});
export type GuestPrivate = z.infer<typeof guestPrivateSchema>;

export const venueInputSchema = z
  .object({
    name: localizedRequired(120, 'Məkanın adını yaz'),
    address: localizedRequired(240, 'Ünvanı yaz'),
    lat: z.number().min(-90, 'En dairəsi -90 və 90 arasıdır').max(90, 'En dairəsi -90 və 90 arasıdır').nullable(),
    lng: z.number().min(-180, 'Uzunluq -180 və 180 arasıdır').max(180, 'Uzunluq -180 və 180 arasıdır').nullable(),
    halls: z.array(z.object({ id: id.optional(), name: localizedRequired(80, 'Zalın adını yaz'), capacity: z.number({ error: 'Yer sayını yaz' }).int().min(1, 'Yer sayını yaz').max(200_000) })).max(50),
  })
  .refine((item) => (item.lat === null) === (item.lng === null), { path: ['lng'], message: 'Hər iki koordinatı yaz və ya ikisini də boş qoy' });
export type VenueInput = z.infer<typeof venueInputSchema>;
export const typeInputSchema = z.object({ name: localizedRequired(60, 'Tipin adını yaz') });
export const altSchema = z.object({ alt: localized(200) });

const day = z.iso.date();
const lang = z.enum(LOCALES).default(DEFAULT_LOCALE);
export const langSchema = z.object({ lang });
export const EVENT_PERIODS = ['upcoming', 'past'] as const;
export const eventsQuerySchema = z.object({
  lang,
  q: search,
  type: z.string().max(80).optional(),
  format: z.enum(EVENT_FORMATS).optional(),
  /** Bakı günü. from və ya to verilsə, when nəzərə alınmır. */
  from: day.optional(),
  to: day.optional(),
  when: z.enum(EVENT_PERIODS).default('upcoming'),
  page,
  size: z.coerce.number().int().min(1).max(100).default(12),
});
export const guestsQuerySchema = z.object({ lang, q: search, page });
export const adminEventsQuerySchema = z.object({ q: search, state: z.enum(EVENT_STATES).optional(), page });
export const adminListQuerySchema = z.object({ q: search, page });

export type ImageRef = { id: string; width: number; height: number; widths: number[]; alt: string };
export type EventCard = {
  slug: string;
  title: string;
  summary: string;
  type: { slug: string; name: string };
  format: EventFormat;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  guests: string[];
  cover: ImageRef | null;
  cancelled: boolean;
  /** null: bilet satışı qurulmayıb və ya bitib */
  sale: SaleSummary | null;
};
export type GuestCard = { slug: string; name: string; role: string; photo: ImageRef | null };
export type EventPageData = Omit<EventCard, 'guests' | 'venue'> & {
  description: string;
  refund: string;
  ageLimit: number | null;
  cancelReason: string;
  venue: { name: string; address: string; hall: string | null; lat: number | null; lng: number | null } | null;
  guests: GuestCard[];
  sessions: { startsAt: string; endsAt: string | null; title: string; hall: string | null; guest: string | null }[];
  faq: { question: string; answer: string }[];
  sponsors: { name: string; url: string }[];
  similar: EventCard[];
  /** Sual və səsvermə səhifəsi açıqdır */
  live: boolean;
  /** Tədbirin onlayn zalı var: biletlə evdən qoşulmaq olur */
  online: boolean;
  /** Foto, video və ya təqdimatı arxivdə açıqdır */
  archived: boolean;
  updatedAt: string;
  /** Tərcüməsi olan dillər. Axtarış sistemlərinə yalnız bunlar göstərilir. */
  locales: Locale[];
};
export type GuestPageData = GuestCard & { bio: string; links: { label: string; url: string }[]; upcoming: EventCard[]; past: EventCard[]; locales: Locale[] };
export type EventTypeRef = { slug: string; name: string };
export type SitemapEntry = { slug: string; updatedAt: string; locales: Locale[] };

export type MediaRow = { id: string; width: number; height: number; widths: number[]; alt: Localized };
export type AdminEventRow = { id: string; title: string; slug: string; type: string; state: EventState; startsAt: string | null; publishAt: string | null; venue: string | null; deletedAt: string | null };
export type AdminEvent = { id: string; version: number; state: EventState; publishAt: string | null; everPublished: boolean; cancelReason: Localized; event: EventInput & { slug: string }; cover: MediaRow | null };
export type AdminGuestRow = { id: string; slug: string; name: string; role: string; visible: boolean; events: number };
export type AdminGuest = { id: string; events: number; guest: GuestInput & { slug: string }; photo: MediaRow | null };
export type AdminVenue = VenueInput & { id: string; events: number };
export type AdminType = { id: string; slug: string; name: Localized; events: number };
export type EventOptions = { types: { id: string; name: string }[]; venues: { id: string; name: string; halls: { id: string; name: string }[] }[]; guests: PersonRef[] };
