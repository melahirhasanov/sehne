import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { SiteProvider } from '@/components/site/site-context';
import { SITE_MESSAGES } from '@/i18n/messages';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/lib/seo';
import { getSite } from '@/lib/site-api';
import { cookies } from 'next/headers';
import { SiteBody } from '@/components/site/site-theme';
import { fontVariables } from '../fonts';
import '../globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const [t, { seo }] = await Promise.all([getTranslations('meta'), getSite(await getLocale())]);
  return { metadataBase: new URL(SITE_URL), title: { default: seo.title || t('title'), template: `%s | ${t('brand')}` }, description: seo.description || t('description') };
}

export default async function SiteLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const [site, preferences] = await Promise.all([getSite(locale), cookies()]);
  const mode = preferences.get('sehne-mode')?.value === 'light' ? 'light' : 'dark';
  return (
    <html lang={locale} className={fontVariables} data-scroll-behavior="smooth">
      <SiteBody initial={mode}><NextIntlClientProvider messages={SITE_MESSAGES[locale]}><SiteProvider site={site}>{children}</SiteProvider></NextIntlClientProvider></SiteBody>
    </html>
  );
}
