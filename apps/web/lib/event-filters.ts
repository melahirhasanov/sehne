import { EVENT_FORMATS, type EventFormat } from '@sehne/shared';

export type Search = Record<string, string | string[] | undefined>;
export type View = 'upcoming' | 'past' | 'calendar';
export type Filters = { q: string; type: string; format: EventFormat | ''; from: string; to: string; view: View; month: string; page: number };

const isDay = (value: string) => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** Ünvandakı yanlış dəyər səhifəni sındırmır, sadəcə nəzərə alınmır. */
export function readFilters(search: Search, today: string): Filters {
  const one = (key: string) => [search[key]].flat()[0]?.trim() ?? '';
  const day = (key: string) => (isDay(one(key)) ? one(key) : '');
  const month = one('month');
  const page = Number(one('page'));
  return {
    q: one('q').slice(0, 100),
    type: /^[a-z0-9-]{1,80}$/.test(one('type')) ? one('type') : '',
    format: EVENT_FORMATS.find((format) => format === one('format')) ?? '',
    from: day('from'),
    to: day('to'),
    view: one('view') === 'past' ? 'past' : one('view') === 'calendar' ? 'calendar' : 'upcoming',
    month: isDay(`${month}-01`) ? month : today.slice(0, 7),
    page: Number.isInteger(page) && page > 0 && page <= 100_000 ? page : 1,
  };
}

/** Yalnız susmaya görə olmayan dəyərlər ünvana düşür. */
export function filterHref(filters: Filters, changes: Partial<Filters> = {}): string {
  const next = { ...filters, page: 1, ...changes };
  const params = new URLSearchParams();
  for (const key of ['q', 'type', 'format', 'from', 'to'] as const) if (next[key]) params.set(key, next[key]);
  if (next.view !== 'upcoming') params.set('view', next.view);
  if (next.view === 'calendar') params.set('month', next.month);
  if (next.page > 1) params.set('page', String(next.page));
  const text = params.toString();
  return `/tedbirler${text ? `?${text}` : ''}`;
}

export const shiftMonth = (month: string, by: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);

/** Ayın həftələri, bazar ertəsindən başlayır. Başqa ayın günləri null olur. */
export function monthGrid(month: string): (string | null)[][] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: (first.getUTCDay() + 6) % 7 }, () => null);
  for (let day = 1; day <= count; day++) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
