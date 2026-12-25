import type { Metadata } from 'next';
import Form from 'next/form';
import { getLocale, getTranslations } from 'next-intl/server';
import { GuestList } from '@/components/site/guest-list';
import { PageLinks } from '@/components/site/page-links';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { getPathname, Link } from '@/i18n/navigation';
import { readFilters } from '@/lib/event-filters';
import { pageMeta } from '@/lib/seo';
import { getGuests } from '@/lib/site-api';

export async function generateMetadata({ searchParams }: PageProps<'/[locale]/qonaqlar'>): Promise<Metadata> {
  const [t, locale, search] = await Promise.all([getTranslations('guests'), getLocale(), searchParams]);
  const { q, page } = readFilters(search, '');
  return { ...pageMeta({ href: page > 1 ? `/qonaqlar?page=${page}` : '/qonaqlar', locale, title: t('title'), description: t('description') }), ...(q && { robots: { index: false, follow: true } }) };
}

export default async function GuestsPage({ searchParams }: PageProps<'/[locale]/qonaqlar'>) {
  const [t, locale, search] = await Promise.all([getTranslations('guests'), getLocale(), searchParams]);
  const { q, page } = readFilters(search, '');
  const data = await getGuests({ lang: locale, q, page });
  return (
    <SiteShell>
      <h1 className="text-5xl sm:text-7xl">{t('title')}</h1>
      <Form key={q} action={getPathname({ href: '/qonaqlar', locale })} role="search" className="mt-8 mb-10 grid items-end gap-4 sm:max-w-2xl sm:grid-cols-[1fr_auto]"><Field label={t('search')} name="q" type="search" maxLength={100} defaultValue={q} /><Button type="submit">{t('find')}</Button></Form>
      {data.items.length ? <GuestList guests={data.items} /> : <div className="border-t border-line py-10"><h2 className="text-3xl">{q || data.total ? t('notFound') : t('empty')}</h2>{(q || data.total > 0) && <Button asChild variant="secondary" className="mt-6"><Link href="/qonaqlar">{t('all')}</Link></Button>}</div>}
      <PageLinks data={data} href={(next) => `/qonaqlar?${new URLSearchParams({ ...(q && { q }), page: String(next) })}`} />
    </SiteShell>
  );
}
