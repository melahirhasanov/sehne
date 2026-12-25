'use client';

import { LOCALES } from '@sehne/shared';
import NextLink from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { getPathname, Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { ThemeSwitch } from './site-theme';
import { AnyLink, useSite } from './site-context';

const LINKS = [{ href: '/tedbirler', key: 'events' }, { href: '/qonaqlar', key: 'guests' }, { href: '/arxiv', key: 'archive' }, { href: '/kurslar', key: 'courses' }] as const;
const ORGANIZE = { href: '/tedbir-teskil-et', key: 'organize' } as const;
const FOOTER = [...LINKS, ORGANIZE, { href: '/kimi-gormek-isteyirsen', key: 'wish' }, { href: '/sertifikat', key: 'verify' }] as const;
const SOCIAL = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', telegram: 'Telegram' };
const item = 'inline-flex min-h-11 items-center underline-offset-4 hover:underline aria-[current=page]:underline';

/** Eyni səhifənin başqa dildəki ünvanı. Bütün mətn dəyişdiyi üçün səhifə tam yüklənir. */
function Languages() {
  const t = useTranslations('nav');
  const locale = useLocale();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  return (
    <ul aria-label={t('language')} className="flex">
      {LOCALES.map((code) => (
        <li key={code}><a href={getPathname({ href: pathname, locale: code }) + (query && `?${query}`)} hrefLang={code} lang={code} aria-label={`${code.toUpperCase()}, ${t(`names.${code}`)}`} aria-current={code === locale ? 'true' : undefined} className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium uppercase hover:underline aria-[current=true]:font-bold aria-[current=true]:underline aria-[current=true]:decoration-2 aria-[current=true]:underline-offset-6">{code}</a></li>
      ))}
    </ul>
  );
}

export function SkipLink({ href }: { href: string }) {
  const t = useTranslations('nav');
  return <a href={href} className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-accent focus:px-4 focus:py-3 focus:text-on-accent">{t('skip')}</a>;
}

export function SiteHeader({ className }: { className?: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { banner, pages } = useSite();
  return (
    <header className={cn('flex flex-wrap items-center gap-x-2 sm:gap-x-6 px-5 py-3 font-medium sm:px-10', className)}>
      {banner && <p role="region" aria-label={t('banner')} className="-mx-5 -mt-3 mb-3 w-[calc(100%+2.5rem)] bg-accent px-5 py-2.5 text-on-accent sm:-mx-10 sm:w-[calc(100%+5rem)] sm:px-10 print:hidden">{banner.href ? <AnyLink href={banner.href} className="underline underline-offset-4 hover:no-underline">{banner.text}</AnyLink> : banner.text}</p>}
      <Link href="/" className="display inline-flex min-h-11 items-center text-2xl">{t('brand')}</Link>
      <nav aria-label={t('label')} className="order-last flex w-full flex-wrap gap-x-3 text-sm sm:gap-x-5 sm:text-base md:order-none md:w-auto md:gap-x-6">
        {LINKS.map(({ href, key }) => <Link key={key} href={href} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined} className={item}>{t(key)}</Link>)}
        <Link href={ORGANIZE.href} aria-current={pathname === ORGANIZE.href ? 'page' : undefined} className={cn(item, 'max-lg:hidden')}>{t(ORGANIZE.key)}</Link>
        {pages.filter((page) => page.inMenu).map((page) => <Link key={page.slug} href={`/${page.slug}`} aria-current={pathname === `/${page.slug}` ? 'page' : undefined} className={cn(item, 'max-lg:hidden')}>{page.title}</Link>)}
        <NextLink href="/daxil-ol" className={cn(item, 'font-semibold md:hidden')}>{t('login')}</NextLink>
      </nav>
      <div className="ml-auto flex items-center gap-x-1 lg:gap-x-4"><ThemeSwitch /><Languages /><NextLink href="/daxil-ol" className={cn(item, 'font-semibold max-md:hidden')}>{t('login')}</NextLink></div>
    </header>
  );
}

export function SiteFooter() {
  const t = useTranslations('nav');
  const site = useSite();
  return (
    <footer className="grid gap-x-12 gap-y-8 border-t border-line px-5 py-10 sm:grid-cols-2 sm:px-10 lg:grid-cols-[1fr_1fr_1.2fr]">
      <ul aria-label={t('label')} className="grid content-start sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-1">{FOOTER.map(({ href, key }) => <li key={key}><Link href={href} className={item}>{t(key)}</Link></li>)}</ul>
      {site.pages.length > 0 && <ul aria-label={t('menu')} className="grid content-start">{site.pages.map((page) => <li key={page.slug}><Link href={`/${page.slug}`} className={item}>{page.title}</Link></li>)}</ul>}
      <address className="grid content-start not-italic">
        <p className="display mb-2 text-3xl">{t('place')}</p>
        {site.address && <p className="max-w-[40ch] py-2">{site.address}</p>}
        {site.phone && <p><a href={`tel:${site.phone.replace(/[^+\d]/g, '')}`} className={item}>{site.phone}</a></p>}
        {site.email && <p><a href={`mailto:${site.email}`} className={item}>{site.email}</a></p>}
        {site.links.length > 0 && <ul className="flex flex-wrap gap-x-5">{site.links.map(({ name, url }) => <li key={name}><a href={url} target="_blank" rel="noreferrer" className={item}>{SOCIAL[name]}</a></li>)}</ul>}
      </address>
    </footer>
  );
}
