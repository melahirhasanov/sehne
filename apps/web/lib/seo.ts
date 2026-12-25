import { DEFAULT_LOCALE, type Locale, LOCALES } from '@sehne/shared';
import type { Metadata } from 'next';
import { getPathname } from '@/i18n/navigation';

export const SITE_URL = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
export const urlOf = (href: string, locale: Locale) => SITE_URL + getPathname({ href, locale }).replace(/\/$/, '');
export const languagesOf = (href: string, locales: readonly Locale[] = LOCALES) => ({ ...Object.fromEntries(locales.map((locale) => [locale, urlOf(href, locale)])), 'x-default': urlOf(href, DEFAULT_LOCALE) });

/** Tərcüməsi olmayan dildə səhifə azərbaycanca mətn göstərir, ona görə əsas ünvan azərbaycanca olandır. */
export function pageMeta({ href, locale, locales = LOCALES, title, description, image }: { href: string; locale: Locale; locales?: readonly Locale[]; title?: string; description: string; image?: string }): Metadata {
  const canonical = urlOf(href, locales.includes(locale) ? locale : DEFAULT_LOCALE);
  return {
    ...(title && { title }),
    description,
    alternates: { canonical, languages: languagesOf(href, locales) },
    openGraph: { type: 'website', url: canonical, locale, title, description, images: [{ url: image ?? `/og/${locale}`, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' },
  };
}

/** < işarəsi qaçırılır ki, tədbir mətni script teqini bağlaya bilməsin. */
export const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');
