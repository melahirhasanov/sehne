'use client';

import type { SigningBoard, SigningEventRow, SigningPerson } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Check, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { useLive } from '@/lib/use-live';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { BackLink } from './form-parts';

export function QueueList() {
  const t = useTranslations('queue');
  const { dateTime } = useLabels();
  const events = useQuery({ queryKey: ['queue'], queryFn: () => api<SigningEventRow[]>('/admin/signing'), staleTime: 0 });
  return (
    <>
      <PageHead title={t('list')} text={t('listText')} />
      <Loadable query={events}>
        {(rows) => !rows.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <ul className="border-t border-line">
            {rows.map((event) => (
              <li key={event.id} className="border-b border-line">
                <Link href={`/admin/imza/${event.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4 hover:underline">
                  <span className="min-w-0"><span className="text-xl font-semibold break-words">{event.title}</span><span className="block text-muted">{dateTime(event.startsAt)}{event.venue && `, ${event.venue}`}</span></span>
                  <span className="nums font-medium">{t('row', { waiting: event.waiting, done: event.done })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </>
  );
}

function People({ title, empty, rows, note, children }: { title: string; empty: string; rows: SigningPerson[]; note?: ReactNode; children?: (row: SigningPerson) => ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-2xl">{title}</h2>
      {!rows.length ? <p className="text-muted">{empty}</p> : (
        <ol className="border-t border-line">
          {rows.map((row) => (
            <li key={row.ticketId} className="flex items-center gap-4 border-b border-line py-2">
              <span className="display nums min-w-14 text-3xl">{row.number}</span>
              <span className="min-w-0 flex-1 break-words"><span className="font-semibold">{row.dedication || row.name}</span>{row.dedication && <span className="block text-muted">{row.name}</span>}</span>
              {children?.(row)}
            </li>
          ))}
        </ol>
      )}
      {note}
    </section>
  );
}

function Panel({ initial }: { initial: SigningBoard }) {
  const t = useTranslations('queue');
  const { data, stale, refresh, replace } = useLive(initial.slug, () => api<SigningBoard>(`/admin/signing/${initial.id}`), initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { person } = data;
  const act = async (name: string, path: string, body?: object) => {
    if (busy) return;
    setBusy(name);
    setFailure(null);
    try {
      replace(await api<SigningBoard>(`/admin/signing/${data.id}${path}`, { method: 'POST', body }));
    } catch (error) {
      setFailure(messageOf(error));
      await refresh();
    }
    setBusy(null);
  };
  const next = (skip: boolean) => act(skip ? 'skip' : 'next', '/next', { current: person?.ticketId ?? null, skip });
  const back = (row: SigningPerson) => <Button variant="secondary" className="px-4" aria-label={t('returnNamed', { number: row.number })} loading={busy === row.ticketId} disabled={busy !== null} onClick={() => void act(row.ticketId, `/tickets/${row.ticketId}/back`)}>{t('return')}</Button>;
  const nothing = !person && !data.next.length;
  return (
    <>
      <PageHead title={data.title} text={t('counts', { waiting: data.waiting, done: data.done })}><Button asChild variant="secondary"><a href={`/tedbirler/${data.slug}/ekran`} target="_blank" rel="noreferrer">{t('screen')}<ExternalLink aria-hidden className="size-5" /></a></Button></PageHead>
      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-5">
          {stale && <Notice>{t('stale')}</Notice>}
          {data.paused && <Notice>{t('paused')}</Notice>}
          {/* Müəllif masanın o biri tərəfindən oxuyur: ad ekranın ən böyük yazısıdır. */}
          <div aria-live="polite" className="grid min-h-80 content-center gap-3 bg-surface p-6 sm:p-10">
            {person ? (
              <>
                <p className="display nums text-6xl text-accent">{person.number}</p>
                <p className="text-lg">{person.dedication ? t('write') : t('noName')}</p>
                <p className="display text-[clamp(2.75rem,8vw,6rem)] break-words">{person.dedication || person.name}</p>
                {person.dedication && <p className="text-lg">{t('person', { name: person.name })}</p>}
              </>
            ) : <><p className="display text-4xl">{t('nobody')}</p><p>{nothing ? t('queueEmpty') : t('nobodyText')}</p></>}
          </div>
          {person && person.book !== 'none' && (
            <div className="flex flex-wrap items-center gap-4">
              <p className={`flex items-center gap-2 font-medium ${person.book === 'given' ? 'text-good' : 'text-warn'}`}>{person.book === 'given' ? <Check aria-hidden className="size-5" /> : <BookOpen aria-hidden className="size-5" />}{t(person.book === 'given' ? 'given' : 'book')}</p>
              <Button variant={person.book === 'given' ? 'quiet' : 'secondary'} loading={busy === 'book'} disabled={busy !== null} onClick={() => void act('book', `/tickets/${person.ticketId}/book`, { given: person.book !== 'given' })}>{t(person.book === 'given' ? 'undoGive' : 'give')}</Button>
            </div>
          )}
          {failure && <Notice tone="bad">{failure}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button className="min-h-16 flex-1 basis-60 text-xl" loading={busy === 'next'} disabled={busy !== null || data.paused || nothing} onClick={() => void next(false)}>{t(!person ? (data.opened ? 'call' : 'first') : data.next.length ? 'call' : 'finish')}</Button>
            {person && <Button variant="secondary" className="min-h-16" loading={busy === 'skip'} disabled={busy !== null || data.paused} onClick={() => void next(true)}>{t('skip')}</Button>}
            <Button variant="secondary" className="min-h-16" loading={busy === 'pause'} disabled={busy !== null} onClick={() => void act('pause', '/pause', { paused: !data.paused })}>{t(data.paused ? 'resume' : 'pause')}</Button>
          </div>
        </div>
        <div className="grid min-w-0 content-start gap-8">
          <People title={t('next')} empty={t('noNext')} rows={data.next} note={(data.absent > 0 || data.withoutSlot > 0) && <p className="mt-3 text-muted">{[data.absent > 0 && t('absent', { count: data.absent }), data.withoutSlot > 0 && t('without', { count: data.withoutSlot })].filter(Boolean).join('. ')}</p>} />
          <People title={t('skipped')} empty={t('noSkipped')} rows={data.skipped}>{back}</People>
          <People title={t('recent')} empty={t('noRecent')} rows={data.recent}>{back}</People>
        </div>
      </div>
    </>
  );
}

export function Queue({ id }: { id: string }) {
  const t = useTranslations('queue');
  const board = useQuery({ queryKey: ['queue', id], queryFn: () => api<SigningBoard>(`/admin/signing/${id}`), staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
  return <><BackLink href="/admin/imza">{t('back')}</BackLink><Loadable query={board}>{(data) => <Panel initial={data} />}</Loadable></>;
}
