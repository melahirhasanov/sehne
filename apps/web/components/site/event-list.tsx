import type { EventCard } from '@sehne/shared';
import { Ban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useDates } from '@/lib/use-dates';
import { SaleLine } from './sale';
import { LinkPending } from './link-pending';

export function Cancelled() {
  const t = useTranslations('event');
  return <span className="inline-flex items-center gap-1.5 font-semibold text-bad"><Ban aria-hidden className="size-4" />{t('cancelled')}</span>;
}

/** Teatr proqramı kimi sətirlər. level: üst başlığa uyğun səviyyə. */
export function EventList({ events, level = 'h2' }: { events: EventCard[]; level?: 'h2' | 'h3' }) {
  const t = useTranslations('event');
  const dates = useDates();
  const Heading = level;
  return (
    <ol className="border-b border-line">
      {events.map((event) => (
        <li key={event.slug} className="group relative grid gap-x-8 gap-y-2 border-t border-line py-5 hover:bg-surface sm:grid-cols-[11rem_1fr] lg:grid-cols-[11rem_1fr_14rem]">
          <p className="sm:pl-3"><time dateTime={event.startsAt}><span className="text-lg font-semibold">{dates.day(event.startsAt)}</span><br /><span className="text-muted">{dates.weekday(event.startsAt)}, {dates.time(event.startsAt)}</span></time></p>
          <div className="min-w-0">
            <Heading className="text-3xl break-words sm:text-4xl"><Link href={`/tedbirler/${event.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2">{event.title}<LinkPending /></Link></Heading>
            <p className="mt-2 max-w-[60ch]">{event.summary}</p>
            {event.guests.length > 0 && <p className="mt-1 text-muted">{event.guests.join(', ')}</p>}
          </div>
          <p className="text-muted sm:col-start-2 lg:col-start-3 lg:pr-3 lg:text-right">{event.cancelled && <><Cancelled /><br /></>}{event.type.name}<br />{event.venue ?? t('formats.ONLINE')}{event.format === 'HYBRID' && <><br />{t('formats.HYBRID')}</>}{event.sale && <span className="mt-1 block font-semibold text-ink"><SaleLine sale={event.sale} /></span>}</p>
        </li>
      ))}
    </ol>
  );
}
