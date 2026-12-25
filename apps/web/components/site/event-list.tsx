import type { EventCard } from '@sehne/shared';
import Image from 'next/image';
import { stageKind } from '@/lib/stage-kind';
import { OPEN_STAGE } from '../stage/posters';
import { Picture } from '../ui/picture';
import { ArrowUpRight, Ban } from 'lucide-react';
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
        <li key={event.slug} className="group relative grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-t border-line/60 py-5 hover:bg-surface focus-within:bg-surface sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[11rem_minmax(0,1fr)_13rem_3rem]">
          <div className="row-span-3 aspect-[4/5] self-start overflow-hidden rounded-lg bg-surface sm:aspect-square lg:aspect-[4/3] lg:row-span-2 lg:self-center">
            {event.cover
              ? <Picture image={event.cover} alt="" sizes="(min-width: 1024px) 176px, (min-width: 640px) 144px, 80px" className="size-full object-cover" />
              : <Image src={OPEN_STAGE[stageKind(event.type.slug)].wide} alt="" sizes="176px" className="size-full object-cover" />}
          </div>
          <p className="text-accent lg:self-end"><time dateTime={event.startsAt}><span className="text-lg font-semibold">{dates.day(event.startsAt)}</span> <span className="text-muted">{dates.weekday(event.startsAt)}, {dates.time(event.startsAt)}</span></time></p>
          <div className="min-w-0 lg:self-start">
            <Heading className="text-3xl break-words sm:text-4xl"><Link href={`/tedbirler/${event.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2">{event.title}<LinkPending /></Link></Heading>
            <p className="mt-2 max-w-[60ch]">{event.summary}</p>
            {event.guests.length > 0 && <p className="mt-1 text-muted">{event.guests.join(', ')}</p>}
          </div>
          <p className="text-muted col-start-2 lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:text-right">{event.cancelled && <><Cancelled /><br /></>}{event.type.name}<br />{event.venue ?? t('formats.ONLINE')}{event.format === 'HYBRID' && <><br />{t('formats.HYBRID')}</>}{event.sale && <span className="mt-1 block font-semibold text-ink"><SaleLine sale={event.sale} /></span>}</p>
          <span className="hidden size-10 place-items-center rounded-full border border-line group-hover:bg-accent group-hover:text-on-accent lg:col-start-4 lg:row-span-2 lg:row-start-1 lg:grid"><ArrowUpRight aria-hidden className="size-5" /></span>
        </li>
      ))}
    </ol>
  );
}
