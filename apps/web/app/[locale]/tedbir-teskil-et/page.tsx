import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { EventRequestForm } from '@/components/site/event-request-form';
import { SiteShell } from '@/components/site/site-shell';
import { pageMeta } from '@/lib/seo';
import { getRequestTypes } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('request'), getLocale()]);
  return pageMeta({ href: '/tedbir-teskil-et', locale, title: t('title'), description: t('description') });
}

export default async function Page() {
  const [t, locale] = await Promise.all([getTranslations('request'), getLocale()]);
  const types = await getRequestTypes(locale);
  return (
    <SiteShell>
      <h1 className="max-w-[16ch] text-5xl sm:text-7xl">{t('title')}</h1>
      <p className="mt-5 max-w-[60ch] text-xl">{t('description')}</p>
      <EventRequestForm types={types} />
    </SiteShell>
  );
}
