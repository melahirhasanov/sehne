import type { Locale } from '@sehne/shared';

/** Azərbaycanca ünvan prefikssizdir. */
export const sitePath = (locale: Locale | string, path: string) => `${locale === 'az' ? '' : `/${locale}`}${path}`;
