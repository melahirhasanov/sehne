import { DEFAULT_LOCALE, LOCALES } from '@sehne/shared';
import { defineRouting } from 'next-intl/routing';

/** Azərbaycanca ünvanlar prefikssizdir: /tedbirler, /ru/tedbirler, /en/tedbirler. Dili brauzer yox, insan seçir. */
export const routing = defineRouting({ locales: LOCALES, defaultLocale: DEFAULT_LOCALE, localePrefix: 'as-needed', localeDetection: false, localeCookie: false, alternateLinks: false });
