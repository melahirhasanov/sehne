import type { EventCard } from '@sehne/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { bakuDay } from '@/lib/baku-date';
import { type Filters, filterHref, monthGrid, shiftMonth } from '@/lib/event-filters';
import { useDates } from '@/lib/use-dates';
import { EventList } from './event-list';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const arrow = 'inline-grid size-12 place-items-center border border-current hover:bg-surface';

export function Calendar({ events, total, filters, today }: { events: EventCard[]; total: number; filters: Filters; today: string }) {
  const t = useTranslations();
  const dates = useDates();
  const month = String(Number(filters.month.slice(5))) as '1';
  const label = `${t(`monthNames.${month}`)} ${filters.month.slice(0, 4)}`;
  const on = (day: string) => events.filter((event) => bakuDay(event.startsAt) <= day && bakuDay(event.endsAt) >= day);
  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <Link href={filterHref(filters, { month: shiftMonth(filters.month, -1) })} scroll={false} aria-label={t('events.previousMonth')} className={arrow}><ChevronLeft aria-hidden /></Link>
        <Link href={filterHref(filters, { month: shiftMonth(filters.month, 1) })} scroll={false} aria-label={t('events.nextMonth')} className={arrow}><ChevronRight aria-hidden /></Link>
        <h2 className="ml-2 text-3xl sm:text-4xl">{label}</h2>
      </div>
      {total > events.length && <p className="mb-4">{t('events.calendarMore', { shown: events.length, total })}</p>}
      <table className="w-full table-fixed border-collapse max-md:hidden">
        <caption className="sr-only">{label}</caption>
        <thead><tr>{WEEK.map((day) => <th key={day} scope="col" className="border border-line px-2 py-2 text-left font-semibold">{t(`weekdays.${day}`)}</th>)}</tr></thead>
        <tbody>
          {monthGrid(filters.month).map((week, index) => (
            <tr key={index}>
              {week.map((day, at) => (
                <td key={at} className="h-28 border border-line p-2 align-top">
                  {day && <span className={day === today ? 'inline-block bg-accent px-2 font-bold text-on-accent' : 'text-muted'}>{Number(day.slice(8))}{day === today && <span className="sr-only">, {t('events.today')}</span>}</span>}
                  {day && on(day).map((event) => <Link key={event.slug} href={`/tedbirler/${event.slug}`} className="mt-1 block py-1 text-sm leading-snug font-medium break-words hover:underline"><span className="nums text-muted">{dates.time(event.startsAt)}</span> <span className={event.cancelled ? 'line-through' : undefined}>{event.title}</span>{event.cancelled && <span className="block text-bad">{t('event.cancelled')}</span>}</Link>)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {events.length ? <div className="md:hidden"><EventList events={events} level="h3" /></div> : <p className="mt-4 text-lg">{t('events.emptyMonth')}</p>}
    </div>
  );
}
