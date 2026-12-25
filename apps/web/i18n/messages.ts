import type { Locale } from '@sehne/shared';
import az from '../messages/site/az.json';
import en from '../messages/site/en.json';
import ru from '../messages/site/ru.json';

export type SiteMessages = typeof az;
export const SITE_MESSAGES: Record<Locale, SiteMessages> = { az, ru, en };
/** Görüş pəncərəsi dərs otağının komponentlərini işlədir, amma öz sözləri ilə: "müəllim" yox, "aparıcı". */
export const meetingMessages = (locale: Locale) => ({ ...SITE_MESSAGES[locale], room: SITE_MESSAGES[locale].callRoom });
