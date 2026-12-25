import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

/** Yalnız açıq sayt. Sistem səhifələri, API, paylaşım şəkilləri və fayllar kənarda qalır. */
export const config = { matcher: ['/((?!(?:api|_next|og|admin|daxil-ol|sifre|hesab|muellim|sagird|valideyn|otaq|bildirisler|odenisler|qosul|dizayn)(?:/|$)|.*\\..*).*)'] };
