import type { Locale } from '@sehne/shared';
import type { Metadata } from 'next';
import Form from 'next/form';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Calendar } from '@/components/site/calendar';
import { EventList } from '@/components/site/event-list';
import { PageLinks } from '@/components/site/page-links';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Field, SelectField } from '@/components/ui/field';
import { getPathname, Link } from '@/i18n/navigation';
import { bakuDay } from '@/lib/baku-date';
import { type Filters, filterHref, monthGrid, readFilters } from '@/lib/event-filters';
import { pageMeta } from '@/lib/seo';
import { getEvents, getTypes } from '@/lib/site-api';

const FORMATS = ['LIVE', 'ONLINE'] as const;
const VIEWS = ['upcoming', 'past', 'calendar'] as const;
const today = () => bakuDay(Date.now());

export async function generateMetadata({ searchParams }: PageProps<'/[locale]/tedbirler'>): Promise<Metadata> {
  const [t, locale, search] = await Promise.all([getTranslations('events'), getLocale(), searchParams]);
  const filters = readFilters(search, today());
  // Axtarış nəticələri ayrıca səhifə kimi indeksə düşməsin, amma içindəki linklər izlənsin.
  const plain = filterHref(filters, { page: 1 }) === '/tedbirler';
  return { ...pageMeta({ href: plain && filters.page > 1 ? `/tedbirler?page=${filters.page}` : '/tedbirler', locale, title: t('title'), description: t('description') }), ...(!plain && { robots: { index: false, follow: true } }) };
}

async function Results({ filters, locale, now }: { filters: Filters; locale: Locale; now: string }) {
  const t = await getTranslations('events');
  const { q, type, format, from, to, view, month, page } = filters;
  const common = { lang: locale, q, type, format };
  if (view === 'calendar') {
    const days = monthGrid(month).flat().filter((day) => day !== null);
    const data = await getEvents({ ...common, from: days[0], to: days.at(-1), size: 100 });
    return <Calendar events={data.items} total={data.total} filters={filters} today={now} />;
  }
  const data = await getEvents({ ...common, from, to, when: view, page });
  const filtered = Boolean(q || type || format || from || to);
  if (!data.items.length) {
    const beyond = data.total > 0;
    return (
      <div className="border-t border-line py-10">
        <h2 className="text-3xl">{beyond ? t('beyond') : filtered ? t('notFound') : t(`empty.${view}`)}</h2>
        {filtered && !beyond && <p className="mt-3 max-w-[52ch] text-lg">{t('notFoundText')}</p>}
        <Button asChild variant="secondary" className="mt-6"><Link href={beyond ? filterHref(filters) : filtered ? '/tedbirler' : filterHref(filters, { view: view === 'past' ? 'upcoming' : 'past' })}>{beyond ? t('first') : filtered ? t('clear') : t(view === 'past' ? 'views.upcoming' : 'views.past')}</Link></Button>
      </div>
    );
  }
  return (
    <>
      <p className="mb-3 text-muted">{t('count', { count: data.total })}</p>
      <EventList events={data.items} />
      <PageLinks data={data} href={(next) => filterHref(filters, { page: next })} />
    </>
  );
}

const chip = 'inline-flex min-h-11 items-center border border-line px-4 font-medium hover:bg-surface aria-[current=true]:border-accent aria-[current=true]:bg-accent aria-[current=true]:text-on-accent';

export default async function EventsPage({ searchParams }: PageProps<'/[locale]/tedbirler'>) {
  const [t, locale, search] = await Promise.all([getTranslations(), getLocale(), searchParams]);
  const now = today();
  const filters = readFilters(search, now);
  const types = await getTypes(locale);
  const more = [filters.format, filters.view !== 'calendar' && (filters.from || filters.to)].filter(Boolean).length;
  const href = filterHref(filters, { page: filters.page });
  return (
    <SiteShell>
      <h1 className="text-5xl sm:text-7xl">{t('events.title')}</h1>
      <Form key={href} action={getPathname({ href: '/tedbirler', locale })} scroll={false} role="search" className="mt-8 grid gap-4">
        {filters.type && <input type="hidden" name="type" value={filters.type} />}
        {filters.view !== 'upcoming' && <input type="hidden" name="view" value={filters.view} />}
        {filters.view === 'calendar' && <input type="hidden" name="month" value={filters.month} />}
        <div className="grid items-end gap-4 sm:max-w-3xl sm:grid-cols-[1fr_auto]"><Field label={t('events.search')} name="q" type="search" maxLength={100} defaultValue={filters.q} /><Button type="submit">{t('events.find')}</Button></div>
        <details open={more > 0} className="max-w-3xl">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4 hover:no-underline">{t(filters.view === 'calendar' ? 'events.formatOnly' : 'events.more')}</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <SelectField label={t('events.format')} name="format" defaultValue={filters.format === 'HYBRID' ? '' : filters.format}><option value="">{t('events.any')}</option>{FORMATS.map((format) => <option key={format} value={format}>{t(`event.formats.${format}`)}</option>)}</SelectField>
            {filters.view !== 'calendar' && <><Field label={t('events.from')} name="from" type="date" defaultValue={filters.from} /><Field label={t('events.to')} name="to" type="date" defaultValue={filters.to} /></>}
          </div>
        </details>
      </Form>
      {types.length > 1 && (
        <nav aria-label={t('events.types')} className="mt-6"><ul className="flex flex-wrap gap-2">
          {[{ slug: '', name: t('events.allTypes') }, ...types].map((type) => <li key={type.slug}><Link href={filterHref(filters, { type: type.slug })} scroll={false} aria-current={filters.type === type.slug ? 'true' : undefined} className={chip}>{type.name}</Link></li>)}
        </ul></nav>
      )}
      <nav aria-label={t('events.view')} className="mt-8 mb-6"><ul className="flex flex-wrap gap-x-6 text-lg">
        {VIEWS.map((view) => <li key={view}><Link href={filterHref(filters, { view, from: '', to: '' })} scroll={false} aria-current={filters.view === view ? 'true' : undefined} className="inline-flex min-h-11 items-center border-b-3 border-transparent hover:underline aria-[current=true]:border-accent aria-[current=true]:font-bold">{t(`events.views.${view}`)}</Link></li>)}
      </ul></nav>
      <Suspense key={href} fallback={<p role="status" className="min-h-96 text-lg text-muted">{t('events.loading')}</p>}><Results filters={filters} locale={locale} now={now} /></Suspense>
    </SiteShell>
  );
}
