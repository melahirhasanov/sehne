import { useTranslations } from 'next-intl';
import { bakuDate } from './baku-date';

export function useDates() {
  const t = useTranslations();
  const day = (iso: string) => {
    const date = bakuDate(iso);
    return `${date.day} ${t(`months.${date.month}`)} ${date.year}`;
  };
  const weekday = (iso: string) => t(`weekdays.${bakuDate(iso).weekday}`);
  const time = (iso: string) => bakuDate(iso).time;
  /** Bir günlük tədbirdə bitmə tarixi təkrarlanmır. */
  const range = (from: string, to: string) => (day(from) === day(to) ? `${day(from)}, ${time(from)}–${time(to)}` : `${day(from)}, ${time(from)} – ${day(to)}, ${time(to)}`);
  const hours = (slot: { startsAt: string; endsAt: string }) => `${time(slot.startsAt)}–${time(slot.endsAt)}`;
  return { hours, day, weekday, time, range };
}
