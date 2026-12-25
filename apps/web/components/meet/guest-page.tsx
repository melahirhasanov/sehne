'use client';

import { GUEST_HEADER, type GuestMeeting, type JoinResult, type VideoEntry } from '@sehne/shared';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, ApiFailure } from '@/lib/api';
import { focusFirstError } from '@/lib/use-draft';
import { useDates } from '@/lib/use-dates';
import { useLive } from '@/lib/use-live';
import { useProblem } from '@/lib/use-problem';
import { Prejoin } from '../room/prejoin';
import type { Media } from '../room/use-video';
import { SiteShell } from '../site/site-shell';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';

const CallRoom = dynamic(() => import('./call-room'), { ssr: false });

/** Qonağın imzalı nömrəsi: səhifə yenilənsə, yenidən ad yazmır və sırasını itirmir. */
const store = {
  read: (code: string) => { try { return localStorage.getItem(`sehne-meet-${code}`) ?? ''; } catch { return ''; } },
  write: (code: string, guest: string) => { try { localStorage.setItem(`sehne-meet-${code}`, guest); } catch { /* yaddaş bağlıdırsa, yalnız bu vərəqdə qalır */ } },
};

function NameForm({ initial, onJoin }: { initial: string; onJoin: (name: string) => Promise<void> }) {
  const t = useTranslations('meet');
  const explain = useProblem();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError(t('nameError'));
      return focusFirstError();
    }
    setBusy(true);
    setFailure(null);
    await onJoin(name.trim()).catch((reason: unknown) => setFailure(explain(reason)));
    setBusy(false);
  };
  return (
    <form noValidate onSubmit={(event) => void go(event)} className="mt-8 grid max-w-md gap-5">
      <Field label={t('name')} autoComplete="name" maxLength={60} value={name} error={error} onChange={(event) => { setName(event.target.value); setError(undefined); }} />
      {failure && <Notice tone="bad">{failure}</Notice>}
      <Button type="submit" loading={busy} className="justify-self-start">{t('next')}</Button>
    </form>
  );
}

export function GuestPage({ code, initial }: { code: string; initial: GuestMeeting }) {
  const t = useTranslations('meet');
  const locale = useLocale();
  const dates = useDates();
  const explain = useProblem();
  const guest = useRef('');
  const send = useCallback(<T,>(path: string, body?: object) => api<T>(`/meet/${encodeURIComponent(code)}/${path}`, { method: 'POST', body, headers: { [GUEST_HEADER]: guest.current } }), [code]);
  const load = useCallback(() => {
    guest.current ||= store.read(code);
    return api<GuestMeeting>(`/meet/${encodeURIComponent(code)}?lang=${locale}`, { headers: { [GUEST_HEADER]: guest.current } });
  }, [code, locale]);
  const { data: view, stale, refresh } = useLive(initial.live, load, initial, 500);
  const [known, setKnown] = useState(false);
  const [media, setMedia] = useState<Media | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Server qonağı tanımır: kim olduğumuz brauzerdəki nömrədən sonra bilinir.
  useEffect(() => { void refresh().then(() => setKnown(true)); }, [refresh]);

  const say = useRef(explain);
  useEffect(() => { say.current = explain; });
  const translated = useCallback((reason: unknown): never => { throw new ApiFailure(reason instanceof ApiFailure ? reason.status : 0, reason instanceof ApiFailure ? reason.code : 'UNKNOWN', say.current(reason)); }, []);
  const enter = useCallback(() => send<VideoEntry>('enter').catch((reason: unknown) => (reason instanceof ApiFailure && [403, 409].includes(reason.status) ? null : translated(reason))), [send, translated]);
  const join = async (name: string) => {
    const result = await send<JoinResult>('join', { name });
    guest.current = result.guest;
    store.write(code, result.guest);
    await refresh();
  };
  const raise = () => {
    setFailure(null);
    void send('hand', { up: !view.hand }).then(refresh, (reason: unknown) => setFailure(explain(reason)));
  };
  const back = view.stage ? view.stage.replace(/\/canli$/, '') : null;

  if (known && media && view.phase === 'open' && view.gate === null) {
    return (
      <main>
        <CallRoom title={view.title} enter={enter} refresh={refresh} media={media} stale={stale} canSpeak={view.canSpeak} canShare={view.canShare} stage={view.stage} messages={view.messages} onSay={(text) => send('chat', { text }).then(refresh, translated)} hands={new Set()} hand={{ up: view.hand, toggle: raise }} notice={<>{failure && <Notice tone="bad" className="m-2">{failure}</Notice>}{!view.canSpeak && <Notice className="m-2">{t('listen')}</Notice>}</>} onLeave={() => setMedia(null)} />
      </main>
    );
  }
  const frame = (heading: string, text: ReactNode, children?: ReactNode) => (
    <SiteShell>
      <div className="mx-auto max-w-5xl">
        <h1 className="max-w-[20ch] text-4xl break-words sm:text-6xl">{heading}</h1>
        <div className="mt-4 max-w-[60ch] text-lg">{text}</div>
        {children}
        {(view.ticket || back) && <p className="mt-10 flex flex-wrap gap-x-6">{view.ticket && <Link href={`/bilet/${code}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('toTicket')}</Link>}{back && <Link href={back} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('toEvent')}</Link>}</p>}
      </div>
    </SiteShell>
  );
  const when = `${dates.day(view.startsAt)}, ${dates.time(view.startsAt)}`;
  const status = (kind: 'wait' | 'waiting' | 'removed' | 'over' | 'off') => frame(t(kind), <div role="status"><p className="font-semibold">{view.title}</p><p className="mt-2">{t(`${kind}Text`, { date: when })}</p></div>);
  if (view.phase === 'over' || view.phase === 'off') return status(view.phase);
  if (!known) return frame(view.title, <p>{when}</p>, <div className="mt-8 h-32" />);
  if (view.gate === 'removed') return status('removed');
  if (view.gate === 'name') return frame(view.title, <p>{dates.range(view.startsAt, view.endsAt)}</p>, <NameForm initial={view.name} onJoin={join} />);
  if (view.phase === 'wait') return status('wait');
  if (view.gate === 'waiting') return status('waiting');
  return frame(view.title, <p>{t(view.canSpeak ? 'title' : 'listen')}</p>, <div className="mt-8"><Prejoin listenOnly={!view.canSpeak} action={(chosen) => <Button onClick={() => setMedia(chosen)}>{t('join')}</Button>} /></div>);
}
