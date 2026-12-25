import type { EventPageData } from '@sehne/shared';
import { CalendarPlus, Download, ExternalLink, MessageCircleQuestion } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Countdown } from '@/components/site/countdown';
import { ShareButton, VenueMap } from '@/components/site/event-actions';
import { EventList } from '@/components/site/event-list';
import { GuestList } from '@/components/site/guest-list';
import { Prose } from '@/components/site/prose';
import { TicketBox } from '@/components/site/sale';
import { SiteShell } from '@/components/site/site-shell';
import { EventProp } from '@/components/stage/event-prop';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Picture } from '@/components/ui/picture';
import { Link } from '@/i18n/navigation';
import { eventLd, googleCalendarUrl, mapsUrl } from '@/lib/event-links';
import { jsonLd, pageMeta, urlOf } from '@/lib/seo';
import { getEvent } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

export async function generateMetadata({ params }: PageProps<'/[locale]/tedbirler/[slug]'>): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const event = await getEvent(slug, locale);
  if (!event) return {};
  return pageMeta({ href: `/tedbirler/${event.slug}`, locale, locales: event.locales, title: event.title, description: event.summary, image: `/og/${locale}/${event.slug}?v=${Date.parse(event.updatedAt)}` });
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border-t border-line py-8"><h2 className="mb-5 text-3xl sm:text-4xl">{title}</h2>{children}</section>;
}

function EventView({ event, past }: { event: EventPageData; past: boolean }) {
  const t = useTranslations('event');
  const archive = useTranslations('archive');
  const live = useTranslations('live');
  const locale = useLocale();
  const dates = useDates();
  const url = urlOf(`/tedbirler/${event.slug}`, locale);
  const { venue } = event;
  const active = !past && !event.cancelled;
  // Tərcümə yoxdursa mətn azərbaycancadır, ekran oxuyucusu da onu düzgün dildə oxumalıdır.
  const lang = event.locales.includes(locale) ? undefined : 'az';
  return (
    <SiteShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(eventLd(event, url, t('organizer'))) }} />
      <Link href="/tedbirler" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('all')}</Link>
      <div lang={lang}>
        <h1 className="mt-4 max-w-[18ch] text-5xl break-words sm:text-7xl">{event.title}</h1>
        <p className="mt-5 max-w-[60ch] text-xl">{event.summary}</p>
      </div>
      <div className="mt-6 grid justify-items-start gap-3">
        {event.cancelled && <Notice tone="bad"><strong>{t('cancelled')}.</strong> {event.cancelReason}</Notice>}
        {past && !event.cancelled && <Notice>{t('past')}</Notice>}
        {event.archived && <Button asChild><Link href={`/arxiv/${event.slug}`}>{archive('see')}</Link></Button>}
        {event.live && <Button asChild variant="secondary"><Link href={`/tedbirler/${event.slug}/canli`}><MessageCircleQuestion aria-hidden className="size-5" />{live('open')}</Link></Button>}
        {lang && <Notice>{t('untranslated')}</Notice>}
      </div>
      <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 lg:row-span-2">
          {event.cover ? <Picture image={event.cover} alt={event.cover.alt} eager sizes="(min-width: 1024px) 65vw, 100vw" className="max-h-[38rem] w-full object-cover" /> : (
            <div className="relative aspect-[16/10] max-h-[34rem] w-full"><EventProp type={event.type.slug} eager className="absolute inset-0" /></div>
          )}
        </div>
        <aside className="grid content-start gap-6 lg:sticky lg:top-6 lg:row-span-3 lg:self-start">
          <div>
            <p className="text-xl font-semibold"><time dateTime={event.startsAt}>{dates.range(event.startsAt, event.endsAt)}</time></p>
            <p className="text-muted">{dates.weekday(event.startsAt)}, {t('baku')}</p>
            {active && <Countdown startsAt={event.startsAt} endsAt={event.endsAt} />}
          </div>
          {active && event.sale && <TicketBox slug={event.slug} sale={event.sale} />}
          <dl className="border-b border-line">
            {([[t('type'), event.type.name], [t('format'), t(`formats.${event.format}`)], event.ageLimit && [t('age'), t('ageFrom', { age: event.ageLimit })]].filter(Boolean) as [string, string][]).map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-t border-line py-3"><dt className="text-muted">{name}</dt><dd className="text-right font-medium">{value}</dd></div>)}
          </dl>
          {venue && (
            <div className="grid justify-items-start gap-3">
              <div><h2 className="text-2xl">{venue.name}</h2><p className="mt-1">{venue.address}{venue.hall && <><br />{venue.hall}</>}</p></div>
              {venue.lat !== null && venue.lng !== null && <VenueMap lat={venue.lat} lng={venue.lng} name={venue.name} />}
              <a href={mapsUrl(venue)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 underline underline-offset-4 hover:no-underline">{t('directions')}<ExternalLink aria-hidden className="size-4" /></a>
            </div>
          )}
          <div className="grid justify-items-start gap-2">
            {active && <Button asChild variant="secondary"><a href={googleCalendarUrl(event, url)} target="_blank" rel="noreferrer"><CalendarPlus aria-hidden className="size-5" />{t('google')}</a></Button>}
            {active && <Button asChild variant="secondary"><a href={`/api/v1/events/${event.slug}/calendar.ics?lang=${locale}`}><Download aria-hidden className="size-5" />{t('ics')}</a></Button>}
            <ShareButton title={event.title} url={url} />
          </div>
        </aside>
        <div className="min-w-0" lang={lang}>
          {event.cover && <EventProp type={event.type.slug} className="mb-8 aspect-[16/10] max-h-[28rem] w-full sm:aspect-[2/1]" />}
          <Part title={t('about')}><Prose text={event.description} /></Part>
          {event.guests.length > 0 && <Part title={t('guests')}><GuestList guests={event.guests} level="h3" /></Part>}
          {event.sessions.length > 0 && (
            <Part title={t('program')}>
              <ol className="border-b border-line">
                {event.sessions.map((item, index) => (
                  <li key={index} className="grid gap-x-8 gap-y-1 border-t border-line py-4 sm:grid-cols-[9rem_1fr]">
                    <p className="font-semibold"><time dateTime={item.startsAt}>{dates.day(item.startsAt) !== dates.day(event.startsAt) && <span className="block">{dates.day(item.startsAt)}</span>}{dates.time(item.startsAt)}</time>{item.endsAt && `–${dates.time(item.endsAt)}`}</p>
                    <div><h3 className="font-body text-lg font-semibold tracking-normal [font-stretch:normal]">{item.title}</h3>{(item.guest || item.hall) && <p className="text-muted">{[item.guest, item.hall].filter(Boolean).join(', ')}</p>}</div>
                  </li>
                ))}
              </ol>
            </Part>
          )}
          {event.faq.length > 0 && <Part title={t('faq')}><div className="border-b border-line">{event.faq.map((item, index) => <details key={index} className="border-t border-line"><summary className="min-h-12 cursor-pointer py-3 text-lg font-semibold hover:underline">{item.question}</summary><div className="pb-5"><Prose text={item.answer} /></div></details>)}</div></Part>}
          {event.refund && <Part title={t('refund')}><Prose text={event.refund} /></Part>}
          {event.sponsors.length > 0 && <Part title={t('sponsors')}><ul className="flex flex-wrap gap-x-8 gap-y-2 text-lg font-semibold">{event.sponsors.map((item, index) => <li key={index}>{item.url ? <a href={item.url} target="_blank" rel="noreferrer sponsored" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{item.name}</a> : <span className="inline-flex min-h-11 items-center">{item.name}</span>}</li>)}</ul></Part>}
        </div>
      </div>
      {event.similar.length > 0 && <section className="mt-8"><h2 className="mb-6 text-3xl sm:text-4xl">{t('similar')}</h2><EventList events={event.similar} level="h3" /></section>}
    </SiteShell>
  );
}

export default async function EventPage({ params }: PageProps<'/[locale]/tedbirler/[slug]'>) {
  const [{ slug }, locale] = await Promise.all([params, getLocale(), getTranslations()]);
  const event = await getEvent(slug, locale);
  if (!event) notFound();
  return <EventView event={event} past={Date.parse(event.endsAt) < new Date().getTime()} />;
}
