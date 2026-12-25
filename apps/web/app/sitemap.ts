import { type Locale, LOCALES } from '@sehne/shared';
import type { MetadataRoute } from 'next';
import { languagesOf, urlOf } from '@/lib/seo';
import { getSitemap } from '@/lib/site-api';

export const dynamic = 'force-dynamic';

const entries = (href: string, locales: readonly Locale[] = LOCALES, updatedAt?: string): MetadataRoute.Sitemap =>
  locales.map((locale) => ({ url: urlOf(href, locale), ...(updatedAt && { lastModified: updatedAt }), alternates: { languages: languagesOf(href, locales) } }));

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { events, guests, archive, courses, pages } = await getSitemap();
  return [
    ...['/', '/tedbirler', '/qonaqlar', '/arxiv', '/kurslar', '/kimi-gormek-isteyirsen', '/tedbir-teskil-et'].flatMap((href) => entries(href)),
    ...events.flatMap((item) => entries(`/tedbirler/${item.slug}`, item.locales, item.updatedAt)),
    ...archive.flatMap((item) => entries(`/arxiv/${item.slug}`, item.locales, item.updatedAt)),
    ...courses.flatMap((item) => entries(`/kurslar/${item.slug}`, item.locales, item.updatedAt)),
    ...pages.flatMap((item) => entries(`/${item.slug}`, item.locales, item.updatedAt)),
    ...guests.flatMap((item) => entries(`/qonaqlar/${item.slug}`, item.locales, item.updatedAt)),
  ];
}
