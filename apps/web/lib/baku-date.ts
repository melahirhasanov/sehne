import { TIME_ZONE } from '@sehne/shared';

export type Month = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12';

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', year: 'numeric', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/**
 * Bakı vaxtı ilə gün, ay və saat. Chromium-da Azərbaycan dilinin tarix məlumatı yoxdur ("M02 6" yazır),
 * ona görə ay adı tərcümə faylından götürülür.
 */
export function bakuDate(iso: string): { year: number; weekday: Weekday; day: number; month: Month; time: string } {
  const get = Object.fromEntries(parts.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return { year: Number(get.year), weekday: get.weekday as Weekday, day: Number(get.day), month: String(Number(get.month)) as Month, time: `${get.hour}:${get.minute}` };
}

/** Bakıda yay vaxtı yoxdur: fərq həmişə 4 saatdır. */
const OFFSET = 4 * 3_600_000;
/** Bakı günü: 2027-02-13 */
export const bakuDay = (value: string | number): string => new Date(new Date(value).getTime() + OFFSET).toISOString().slice(0, 10);
/** Tarix sahəsi üçün: 2027-02-13T19:00 */
export const toBakuInput = (iso: string | null): string => (iso ? new Date(new Date(iso).getTime() + OFFSET).toISOString().slice(0, 16) : '');
export const fromBakuInput = (value: string): string | null => (value ? new Date(`${value.slice(0, 16)}:00+04:00`).toISOString() : null);
