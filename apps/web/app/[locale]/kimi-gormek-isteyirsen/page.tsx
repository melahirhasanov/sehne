import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { SiteShell } from '@/components/site/site-shell';
import { Wishes } from '@/components/site/wishes';
import { pageMeta } from '@/lib/seo';
import { getWishes } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('wish'), getLocale()]);
  return pageMeta({ href: '/kimi-gormek-isteyirsen', locale, title: t('title'), description: t('description') });
}

export default async function Page() {
  const [t, locale] = await Promise.all([getTranslations('wish'), getLocale()]);
  return <SiteShell><h1 className="max-w-[14ch] text-5xl sm:text-7xl">{t('title')}</h1><p className="mt-5 max-w-[60ch] text-xl">{t('description')}</p><Wishes initial={await getWishes(locale)} /></SiteShell>;
}
