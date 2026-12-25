import 'server-only';
import type { CertificateView, CourseCard, CoursePageData, GuestMeeting, HomeData, PageData, SiteData, StageScreen, StageView, WishView, ArchiveList, ArchivePageData, DemoPayment, EventCard, EventOffer, EventPageData, EventTypeRef, GuestCard, GuestPageData, Locale, OrderView, Paged, SigningScreen, SitemapEntry, TicketView } from '@sehne/shared';
import { cache } from 'react';

const base = `http://127.0.0.1:${process.env.API_PORT ?? 4000}/api/v1`;

/** 404 null qaytarır. Digər xətalar error.tsx səhifəsinə düşür. */
const get = cache(async (path: string): Promise<unknown> => {
  const response = await fetch(base + path, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`API ${response.status}: ${path}`);
  return response.json();
});
const query = (params: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(params).flatMap(([key, value]) => (value === undefined || value === '' ? [] : [[key, String(value)]]))).toString();

export const getEvents = (params: Record<string, string | number | undefined>) => get(`/events?${query(params)}`) as Promise<Paged<EventCard>>;
export const getEvent = (slug: string, lang: Locale) => get(`/events/${encodeURIComponent(slug)}?lang=${lang}`) as Promise<EventPageData | null>;
export const getTypes = (lang: Locale) => get(`/event-types?lang=${lang}`) as Promise<EventTypeRef[]>;
export const getGuests = (params: Record<string, string | number | undefined>) => get(`/guests?${query(params)}`) as Promise<Paged<GuestCard>>;
export const getGuest = (slug: string, lang: Locale) => get(`/guests/${encodeURIComponent(slug)}?lang=${lang}`) as Promise<GuestPageData | null>;
export const getOffer = (slug: string, lang: Locale, invite: string) => get(`/events/${encodeURIComponent(slug)}/tickets?${query({ lang, invite })}`) as Promise<EventOffer | null>;
export const getDemoPayment = (ref: string, lang: Locale) => get(`/demo-bank/${encodeURIComponent(ref)}?lang=${lang}`) as Promise<DemoPayment | null>;
export const getOrder = (token: string, lang: Locale) => get(`/orders/${encodeURIComponent(token)}?lang=${lang}`) as Promise<OrderView | null>;
export const getTicket = (code: string, lang: Locale) => get(`/tickets/${encodeURIComponent(code)}?lang=${lang}`) as Promise<TicketView | null>;
export const getSitemap = () => get('/sitemap') as Promise<{ events: SitemapEntry[]; guests: SitemapEntry[]; archive: SitemapEntry[]; courses: SitemapEntry[]; pages: SitemapEntry[] }>;
const site = cache((lang: Locale) => get(`/site?lang=${lang}`) as Promise<SiteData>);
const NO_SITE: SiteData = { maintenance: false, banner: null, phone: '', email: '', address: '', links: [], pages: [], seo: { title: '', description: '' } };
/** Menyu və altlıq məlumatı. API cavab verməsə də, səhifənin öz xəta ekranı görünsün. */
export const getSite = (lang: Locale) => site(lang).catch(() => NO_SITE);
export const getHome = (lang: Locale) => get(`/home?lang=${lang}`) as Promise<HomeData>;
export const getPage = (slug: string, lang: Locale) => get(`/pages/${encodeURIComponent(slug)}?lang=${lang}`) as Promise<PageData | null>;
export const getCourses = (lang: Locale) => get(`/course-pages?lang=${lang}`) as Promise<CourseCard[]>;
export const getCourse = (slug: string, lang: Locale) => get(`/course-pages/${encodeURIComponent(slug)}?lang=${lang}`) as Promise<CoursePageData | null>;
export const getCertificate = (code: string, lang: Locale) => get(`/certificates/${encodeURIComponent(code)}?lang=${lang}`) as Promise<CertificateView | null>;
export const getStage = (slug: string, lang: Locale) => get(`/events/${encodeURIComponent(slug)}/live?lang=${lang}`) as Promise<StageView | null>;
export const getStageScreen = (slug: string) => get(`/events/${encodeURIComponent(slug)}/live/screen`) as Promise<StageScreen | null>;
export const getMeeting = (code: string, lang: Locale) => get(`/meet/${encodeURIComponent(code)}?lang=${lang}`) as Promise<GuestMeeting | null>;
export const getWishes = (lang: Locale) => get(`/wishes?lang=${lang}`) as Promise<WishView[]>;
export const getSigningScreen = (slug: string, lang: Locale) => get(`/events/${encodeURIComponent(slug)}/signing?lang=${lang}`) as Promise<SigningScreen | null>;
export const getArchive = (params: Record<string, string | number | undefined>) => get(`/archive?${query(params)}`) as Promise<ArchiveList>;
export const getArchivePage = (slug: string, lang: Locale) => get(`/archive/${encodeURIComponent(slug)}?lang=${lang}`) as Promise<ArchivePageData | null>;
export const getRequestTypes = (lang: Locale) => get(`/event-requests/types?lang=${lang}`) as Promise<{ id: string; name: string }[]>;
