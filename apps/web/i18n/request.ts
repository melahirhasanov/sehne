import { DEFAULT_LOCALE, TIME_ZONE } from '@sehne/shared';
import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import system from '../messages/az.json';
import { SITE_MESSAGES } from './messages';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : DEFAULT_LOCALE;
  // Giriş, kabinet və admin yalnız azərbaycancadır, açıq sayt üç dildədir.
  return { locale, timeZone: TIME_ZONE, messages: { ...system, ...SITE_MESSAGES[locale] } };
});
