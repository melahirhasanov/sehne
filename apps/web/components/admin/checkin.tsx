'use client';

import type { CheckinEvent, CheckinTicket, Scan, ScanResult } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, CloudOff, ScanLine, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { flushQueue, type QueuedScan, readQueue, shouldKeep, writeQueue } from '@/lib/scan-queue';
import { SIGNALS } from '@/lib/theme';
import { useCamera } from '@/lib/use-camera';
import { useLabels } from '@/lib/use-labels';
import { uuid } from '@/lib/uuid';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { BackLink } from './form-parts';

const REFRESH_MS = 5000;
/** Eyni QR kameranın qabağında qalanda ikinci dəfə oxunmasın. */
const SAME_CODE_MS = 2500;

export function CheckinList() {
  const t = useTranslations('checkin');
  const { dateTime } = useLabels();
  const events = useQuery({ queryKey: ['checkin'], queryFn: () => api<CheckinEvent[]>('/admin/checkin') });
  return (
    <>
      <PageHead title={t('list')} text={t('listText')} />
      <Loadable query={events}>
        {(rows) => !rows.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <ul className="border-t border-line">
            {rows.map((event) => (
              <li key={event.id} className="border-b border-line">
                <Link href={`/admin/giris/${event.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4 hover:underline">
                  <span className="min-w-0"><span className="block text-xl font-semibold break-words">{event.title}</span><span className="text-muted">{dateTime(event.startsAt)}{event.venue && `, ${event.venue}`}</span></span>
                  <span className="nums font-medium">{t('arrived', { arrived: event.arrived, total: event.total })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </>
  );
}

type Shown = { id: string; time: string; late: boolean } & ({ kind: 'result'; scan: Scan } | { kind: 'queued' } | { kind: 'failed'; text: string });

const LOOK: Record<ScanResult, { icon: typeof Check; signal: keyof typeof SIGNALS }> = {
  ok: { icon: Check, signal: 'pass' },
  used: { icon: Clock, signal: 'used' },
  invalid: { icon: X, signal: 'stop' },
  cancelled: { icon: X, signal: 'stop' },
  wrong_event: { icon: X, signal: 'stop' },
};

function Verdict({ shown }: { shown: Shown | null }) {
  const t = useTranslations('checkin');
  const { dateTime } = useLabels();
  const { icon: Icon, signal } = !shown ? { icon: ScanLine, signal: 'wait' as const } : shown.kind === 'result' ? LOOK[shown.scan.result] : shown.kind === 'queued' ? { icon: CloudOff, signal: 'wait' as const } : LOOK.invalid;
  const scan = shown?.kind === 'result' ? shown.scan : null;
  return (
    <div role="status" className="flex min-h-40 items-center gap-5 p-6" style={SIGNALS[signal]}>
      <Icon aria-hidden className="size-14 shrink-0" strokeWidth={2.5} />
      <div className="min-w-0" key={shown?.id}>
        <p className="text-3xl font-semibold">{!shown ? t('ready') : scan ? t(`results.${scan.result}`) : t(shown.kind === 'queued' ? 'queued' : 'failed')}</p>
        {scan?.holder && <p className="text-xl break-words">{scan.holder}{scan.type && `, ${scan.type}`}</p>}
        {scan?.event && <p className="text-lg break-words">{scan.event}</p>}
        {scan?.result === 'used' && scan.at && <p className="text-lg font-medium">{t('usedAt', { date: dateTime(scan.at) })}</p>}
        {shown?.kind === 'queued' && <p>{t('queuedText')}</p>}
        {shown?.kind === 'failed' && <p>{shown.text}</p>}
      </div>
    </div>
  );
}

function Search({ eventId, onAdmit, onUndone }: { eventId: string; onAdmit: (ticket: CheckinTicket) => Promise<void>; onUndone: () => void }) {
  const t = useTranslations('checkin');
  const { dateTime } = useLabels();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const found = useQuery({ queryKey: ['checkin', eventId, 'search', q], queryFn: () => api<CheckinTicket[]>(`/admin/checkin/${eventId}/search?${new URLSearchParams({ q })}`), enabled: q !== '', staleTime: 0 });
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q')).trim();
    if (text === q) void found.refetch(); else setQ(text);
  };
  const admit = async (ticket: CheckinTicket) => {
    setBusy(ticket.id);
    setFailure(null);
    await onAdmit(ticket).catch((error: unknown) => setFailure(messageOf(error)));
    await found.refetch();
    setBusy(null);
  };
  const undo = async (ticket: CheckinTicket) => {
    await api(`/admin/checkin/${eventId}/tickets/${ticket.id}`, { method: 'DELETE' });
    onUndone();
    await found.refetch();
  };
  return (
    <section>
      <h2 className="mb-4 text-2xl">{t('search')}</h2>
      <form className="mb-4 grid items-end gap-3 sm:grid-cols-[1fr_auto]" onSubmit={find}><Field label={t('searchLabel')} name="q" type="search" minLength={2} required autoComplete="off" /><Button type="submit" variant="secondary">{t('find')}</Button></form>
      {failure && <Notice tone="bad" className="mb-4">{failure}</Notice>}
      {q && (
        <Loadable query={found}>
          {(rows) => !rows.length ? <p role="status">{t('nobody')}</p> : (
            <ul className="border-t border-line">
              {rows.map((ticket) => (
                <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
                  <div className="min-w-0"><p className="text-lg font-semibold break-words">{ticket.holder}</p><p className="nums text-muted">{ticket.type}, {ticket.order}</p>{ticket.checkedInAt && <p className="font-medium">{t('in', { date: dateTime(ticket.checkedInAt) })}</p>}</div>
                  {ticket.checkedInAt ? <Confirm label={t('undo')} title={t('undoTitle')} text={t('undoText', { name: ticket.holder })} action={() => undo(ticket)} /> : <Button loading={busy === ticket.id} disabled={busy !== null} onClick={() => void admit(ticket)}>{t('admit')}</Button>}
                </li>
              ))}
            </ul>
          )}
        </Loadable>
      )}
    </section>
  );
}

function ScannerView({ event, refresh }: { event: CheckinEvent; refresh: () => void }) {
  const t = useTranslations('checkin');
  const { dateTime } = useLabels();
  const [history, setHistory] = useState<Shown[]>([]);
  const [queue, setQueue] = useState<QueuedScan[]>([]);
  const [code, setCode] = useState('');
  const pending = useRef<QueuedScan[]>([]);
  const flushing = useRef(false);
  const seen = useRef({ code: '', at: 0 });
  const eventId = event.id;

  const show = useCallback((item: Shown) => {
    setHistory((current) => [item, ...current.filter((other) => other.id !== item.id)].slice(0, 20));
    if (!item.late) navigator.vibrate?.(item.kind === 'result' && item.scan.result === 'ok' ? 80 : [120, 80, 120]);
  }, []);
  const store = useCallback((list: QueuedScan[]) => {
    pending.current = list;
    writeQueue(eventId, list);
    setQueue(list);
  }, [eventId]);
  const post = useCallback((item: QueuedScan) => api<Scan>(`/admin/checkin/${eventId}/scan`, { method: 'POST', body: item }), [eventId]);

  const flush = useCallback(async () => {
    if (flushing.current || !pending.current.length) return;
    flushing.current = true;
    const sent = new Set<string>();
    try {
      await flushQueue(pending.current, post, (item, result, ok) => {
        sent.add(item.clientId);
        const base = { id: item.clientId, time: item.scannedAt, late: true };
        show(ok ? { ...base, kind: 'result', scan: result as Scan } : { ...base, kind: 'failed', text: messageOf(result) });
      });
    } finally {
      // Göndərilən müddətdə oxunan yeni kodlar da növbədə qalır.
      store(pending.current.filter((item) => !sent.has(item.clientId)));
      flushing.current = false;
      if (sent.size) refresh();
    }
  }, [post, refresh, show, store]);

  useEffect(() => {
    pending.current = readQueue(eventId);
    setQueue(pending.current);
    void flush();
    const online = () => void flush();
    window.addEventListener('online', online);
    const timer = setInterval(online, 15_000);
    return () => {
      window.removeEventListener('online', online);
      clearInterval(timer);
    };
  }, [eventId, flush]);

  const check = async (value: string) => {
    const item = { code: value, clientId: uuid(), scannedAt: new Date().toISOString() };
    const base = { id: item.clientId, time: item.scannedAt, late: false };
    try {
      show({ ...base, kind: 'result', scan: await post(item) });
      refresh();
    } catch (error) {
      if (!shouldKeep(error)) return show({ ...base, kind: 'failed', text: messageOf(error) });
      store([...pending.current, item]);
      show({ ...base, kind: 'queued' });
    }
  };
  const { video, state: cameraState, start, stop } = useCamera((value) => {
    const now = Date.now();
    const repeated = seen.current.code === value && now - seen.current.at < SAME_CODE_MS;
    seen.current = { code: value, at: now };
    if (!repeated) void check(value.slice(0, 200));
  });
  const admit = async (ticket: CheckinTicket) => {
    const clientId = uuid();
    const scan = await api<Scan>(`/admin/checkin/${eventId}/tickets/${ticket.id}`, { method: 'POST', body: { clientId } });
    show({ id: clientId, time: new Date().toISOString(), late: false, kind: 'result', scan });
    refresh();
  };
  const running = cameraState === 'on' || cameraState === 'starting';
  return (
    <>
      <PageHead title={event.title} text={`${dateTime(event.startsAt)}${event.venue ? `, ${event.venue}` : ''}`}><p className="nums text-3xl font-semibold">{t('arrived', { arrived: event.arrived, total: event.total })}</p></PageHead>
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-2">
        <div className="grid content-start gap-4">
          <Verdict shown={history.find((item) => !item.late) ?? null} />
          <div className="relative grid aspect-square w-full max-w-lg place-items-center overflow-hidden bg-black text-white sm:aspect-4/3" hidden={!running}>
            <video ref={video} muted playsInline aria-label={t('aim')} className="absolute inset-0 size-full object-cover" />
            <span aria-hidden className="relative aspect-square w-3/5 border-4 border-white" />
            <p className="absolute inset-x-0 bottom-0 bg-black/70 px-4 py-2 text-center font-medium">{t(cameraState === 'starting' ? 'starting' : 'aim')}</p>
          </div>
          {cameraState === 'denied' && <Notice tone="bad">{t('cameraDenied')}</Notice>}
          {cameraState === 'missing' && <Notice tone="bad">{t('cameraMissing')}</Notice>}
          {cameraState === 'insecure' && <Notice tone="bad">{t('cameraInsecure')}</Notice>}
          <Button className="w-fit" variant={running ? 'secondary' : 'primary'} onClick={running ? stop : start}>{t(running ? 'stop' : 'start')}</Button>
          {queue.length > 0 && <div className="flex flex-wrap items-center gap-4 border border-warn px-4 py-3"><p role="status" className="font-medium text-warn">{t('waiting', { count: queue.length })}</p><Button variant="secondary" onClick={() => void flush()}>{t('sendNow')}</Button></div>}
          <form className="grid items-end gap-3 sm:grid-cols-[1fr_auto]" onSubmit={(submit) => { submit.preventDefault(); if (!code.trim()) return; void check(code.trim()); setCode(''); }}><Field label={t('codeLabel')} autoComplete="off" spellCheck={false} value={code} onChange={(change) => setCode(change.target.value)} /><Button type="submit" variant="secondary">{t('check')}</Button></form>
        </div>
        <div className="grid min-w-0 content-start gap-8">
          <Search eventId={eventId} onAdmit={admit} onUndone={refresh} />
          {event.types.length > 1 && <section><h2 className="mb-4 text-2xl">{t('byType')}</h2><dl className="border-t border-line">{event.types.map((type) => <div key={type.name} className="flex justify-between gap-4 border-b border-line py-3"><dt>{type.name}</dt><dd className="nums font-medium">{type.arrived} / {type.total}</dd></div>)}</dl></section>}
          <section>
            <h2 className="mb-4 text-2xl">{t('history')}</h2>
            {!history.length ? <p className="text-muted">{t('noHistory')}</p> : (
              <ol className="border-t border-line">
                {history.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-x-4 border-b border-line py-3"><span className="min-w-0"><span className="font-semibold">{item.kind === 'result' ? t(`results.${item.scan.result}`) : t(item.kind)}</span>{item.kind === 'result' && item.scan.holder && <span className="break-words">, {item.scan.holder}</span>}{item.kind === 'failed' && <span className="block text-muted">{item.text}</span>}</span><span className="nums text-muted">{dateTime(item.time)}{item.late && `, ${t('fromQueue')}`}</span></li>)}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

export function Scanner({ id }: { id: string }) {
  const t = useTranslations('checkin');
  const queries = useQueryClient();
  const event = useQuery({ queryKey: ['checkin', id], queryFn: () => api<CheckinEvent>(`/admin/checkin/${id}`), refetchInterval: REFRESH_MS });
  const refresh = useCallback(() => void queries.invalidateQueries({ queryKey: ['checkin', id], exact: true }), [queries, id]);
  return <><BackLink href="/admin/giris">{t('back')}</BackLink><Loadable query={event}>{(data) => <ScannerView event={data} refresh={refresh} />}</Loadable></>;
}
