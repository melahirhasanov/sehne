'use client';

import { NOTICE_KINDS, type NoticePage, type NoticePrefs, type NoticeRow } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Bell, CalendarClock, CircleAlert, ClipboardCheck, ClipboardList, CreditCard, type LucideIcon, Megaphone, TrendingDown, UserX, Video } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { messageOf } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty } from '../ui/table';

const ICONS: Record<(typeof NOTICE_KINDS)[number], LucideIcon> = { absent: UserX, work: ClipboardList, quiz: ClipboardList, due: CalendarClock, grade: ClipboardCheck, risk: TrendingDown, invoice: CreditCard, invoice_late: CircleAlert, certificate: Award, meeting: Video, broadcast: Megaphone };
const UNREAD = ['notices', 'unread'] as const;
/** Menyudakı rəqəm. Dəqiqədə bir yenilənir. */
export const useUnread = (enabled: boolean) => useQuery({ queryKey: UNREAD, queryFn: () => api<{ unread: number }>('/notices/unread'), enabled, refetchInterval: 60_000 }).data?.unread ?? 0;

export function Notices() {
  const t = useTranslations('notices');
  const { dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['notices', page], queryFn: () => api<NoticePage>(`/notices?page=${page}`), placeholderData: keepPreviousData, staleTime: 0 });
  const readAll = async () => {
    setBusy(true);
    setError(null);
    await api('/notices/read', { method: 'POST' }).then(() => queries.invalidateQueries({ queryKey: ['notices'] }), (reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  const open = (row: NoticeRow) => {
    if (!row.read) void api(`/notices/${row.id}/read`, { method: 'POST' }).then(() => queries.invalidateQueries({ queryKey: ['notices'] }), () => undefined);
    if (row.href) router.push(row.href);
  };
  return (
    <>
      <PageHead title={t('title')}>{Boolean(query.data?.unread) && <Button variant="secondary" loading={busy} onClick={() => void readAll()}>{t('readAll')}</Button>}</PageHead>
      {error && <Notice tone="bad" className="mb-6">{error}</Notice>}
      <Loadable query={query}>
        {(data) => !data.total ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <>
            <ul className="border-t border-line">
              {data.items.map((row) => {
                const Icon = ICONS[row.kind] ?? Bell;
                const inside = <><Icon aria-hidden className="mt-0.5 size-6" /><span className="min-w-0"><span className={cn('block text-lg break-words', !row.read && 'font-semibold')}>{!row.read && <span className="mr-2 inline-block bg-accent px-1.5 text-sm font-semibold text-on-accent">{t('new')}</span>}{row.title}</span>{row.text && <span className="mt-0.5 block max-w-[70ch] break-words whitespace-pre-line">{row.text}</span>}<span className="mt-1 block text-muted">{dateTime(row.at)}</span></span></>;
                const look = 'grid w-full grid-cols-[2rem_1fr] gap-3 py-4 text-left';
                return <li key={row.id} className="border-b border-line">{row.href || !row.read ? <button type="button" className={cn(look, 'hover:bg-surface')} onClick={() => open(row)}>{inside}</button> : <div className={look}>{inside}</div>}</li>;
              })}
            </ul>
            <Pager data={data} onPage={setPage} />
          </>
        )}
      </Loadable>
    </>
  );
}

export function NoticeSettings() {
  const t = useTranslations('notices');
  const query = useQuery({ queryKey: ['notice-settings'], queryFn: () => api<NoticePrefs>('/notices/settings') });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const change = async (prefs: NoticePrefs) => {
    setError(null);
    setSaved(false);
    await api('/notices/settings', { method: 'PUT', body: prefs }).then(async () => { await query.refetch(); setSaved(true); }, (reason: unknown) => setError(messageOf(reason)));
  };
  return (
    <Loadable query={query}>
      {(prefs) => (
        <div className="grid gap-2">
          <Check checked={prefs.mail} onChange={(event) => void change({ ...prefs, mail: event.target.checked })}>{t('byMail')}</Check>
          <Check checked={prefs.weekly} onChange={(event) => void change({ ...prefs, weekly: event.target.checked })}>{t('weekly')}</Check>
          <p role="status" className="text-muted">{saved && t('saved')}</p>
          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      )}
    </Loadable>
  );
}
