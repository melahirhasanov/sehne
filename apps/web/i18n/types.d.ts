import type { Locale } from '@sehne/shared';
import type system from '../messages/az.json';
import type { SiteMessages } from './messages';

declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof system & SiteMessages;
  }
}
