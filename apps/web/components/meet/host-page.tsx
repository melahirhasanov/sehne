'use client';

import type { GuestAction, HostMeeting, MeetingPerson, VideoEntry } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { Hand, MicOff } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useMode } from '@/lib/mode';
import { useMe } from '@/lib/session';
import { themeStyle } from '@/lib/theme';
import { useDates } from '@/lib/use-dates';
import { useLive } from '@/lib/use-live';
import { BackLink } from '../admin/form-parts';
import { Act } from '../room/panels';
import { Prejoin } from '../room/prejoin';
import { type Media, userOf, type Video } from '../room/use-video';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { CopyLink } from '../ui/copy-link';
import { Loadable, Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';

const CallRoom = dynamic(() => import('./call-room'), { ssr: false, loading: () => <div className="p-6"><Loading /></div> });

function Guest({ person, live, everyone, act }: { person: MeetingPerson; live: Video['people'][number] | undefined; everyone: boolean; act: (id: string, action: GuestAction) => Promise<void> }) {
  const t = useTranslations('meetHost');
  const room = useTranslations('room');
  return (
    <li className="grid gap-2 border-b border-line py-3">
      <p className="flex flex-wrap items-center gap-2"><span className="font-semibold break-words">{person.name}</span>{person.hand && <Hand role="img" aria-label={room('handUp')} className="size-5" />}{live && !live.isMicrophoneEnabled && (everyone || person.speaker) && <MicOff role="img" aria-label={room('micOff')} className="size-4" />}<span className="text-muted">{t(!person.admitted ? 'atDoor' : !live ? 'offline' : person.speaker ? 'speaker' : 'listener')}</span></p>
      <div className="flex flex-wrap gap-2">
        {!person.admitted && <Act variant="primary" run={() => act(person.id, 'admit')}>{t('admit')}</Act>}
        {person.admitted && !person.speaker && <Act variant={person.hand ? 'primary' : 'secondary'} run={() => act(person.id, 'speak')}>{t(everyone ? 'letShare' : 'speak')}</Act>}
        {person.speaker && <Act run={() => act(person.id, 'listen')}>{t(everyone ? 'stopShare' : 'listen')}</Act>}
        {person.hand && <Act run={() => act(person.id, 'lower')}>{t('lower')}</Act>}
        {live?.isMicrophoneEnabled && <Act run={() => act(person.id, 'mute')}>{t('mute')}</Act>}
        <Confirm label={t('remove')} title={t('removeTitle', { name: person.name })} text={t('removeText')} action={() => act(person.id, 'remove')} />
      </div>
    </li>
  );
}

function People({ view, video, act, mode }: { view: HostMeeting; video: Video; act: (id: string, action: GuestAction) => Promise<void>; mode: (changes: Partial<Pick<HostMeeting, 'everyone' | 'waiting'>>) => Promise<void> }) {
  const t = useTranslations('meetHost');
  const [error, setError] = useState<string | null>(null);
  const change = (changes: Parameters<typeof mode>[0]) => { setError(null); void mode(changes).catch((reason: unknown) => setError(messageOf(reason))); };
  const live = new Map(video.people.map((person) => [userOf(person), person]));
  // Əvvəl cavab gözləyənlər, sonra otaqda olanlar.
  const rank = (person: MeetingPerson) => (!person.admitted ? 0 : person.hand ? 1 : person.speaker ? 2 : live.has(person.id) ? 3 : 4);
  const people = [...view.people].sort((a, b) => rank(a) - rank(b));
  return (
    <div className="grid gap-5 p-4">
      <div><Check checked={view.everyone} onChange={(event) => change({ everyone: event.target.checked })}>{t('everyone')}</Check><Check checked={view.waiting} onChange={(event) => change({ waiting: event.target.checked })}>{t('waiting')}</Check>{error && <Notice tone="bad">{error}</Notice>}</div>
      {view.link && <CopyLink label={t('link')} value={view.link} />}
      {people.length ? <ul className="border-t border-line">{people.map((person) => <Guest key={person.id} person={person} live={live.get(person.id)} everyone={view.everyone} act={act} />)}</ul> : <p className="text-muted">{t('nobody')}</p>}
    </div>
  );
}

function Body({ initial }: { initial: HostMeeting }) {
  const t = useTranslations('meetHost');
  const dates = useDates();
  const { data: me } = useMe();
  const base = `/meetings/${initial.id}`;
  const { data: view, stale, refresh } = useLive(initial.live, useCallback(() => api<HostMeeting>(base), [base]), initial, 300);
  const [media, setMedia] = useState<Media | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enter = useCallback((device: string) => api<VideoEntry>(`${base}/enter`, { method: 'POST', body: { device } }), [base]);
  const home = me?.areas.includes('admin') && me.permissions.includes('meeting.run') ? '/admin/gorusler' : '/bildirisler';
  const open = view.phase === 'open';
  const run = async (path: string, body?: object, method: 'POST' | 'PUT' = 'POST') => { await api(`${base}/${path}`, { method, body }); await refresh(); };
  const go = async (chosen: Media) => {
    setBusy(true);
    setError(null);
    try {
      if (!open) await run('open');
      setMedia(chosen);
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  if (media && open) {
    return (
      <CallRoom
        title={view.title} enter={enter} refresh={refresh} media={media} stale={stale} canSpeak canShare stage={view.stage} messages={view.messages}
        onSay={(text) => run('chat', { text })} hands={new Set(view.people.filter((person) => person.hand).map((person) => person.id))}
        people={{ badge: view.people.filter((person) => !person.admitted || person.hand).length, panel: (video) => <People view={view} video={video} act={(id, action) => run(`guests/${id}`, { action })} mode={(changes) => run('mode', { everyone: view.everyone, waiting: view.waiting, ...changes }, 'PUT')} /> }}
        onLeave={() => setMedia(null)} end={<Confirm label={t('end')} title={t('endTitle')} text={t('endText')} action={() => run('close')} />}
      />
    );
  }
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-10 lg:py-12">
      <BackLink href={home}>{t('back')}</BackLink>
      <PageHead title={view.title} text={dates.range(view.startsAt, view.endsAt)} />
      {view.phase === 'off' ? <Notice tone="bad" className="w-fit">{t('off')}</Notice> : !open && !view.canOpen ? <Notice className="w-fit">{t('over')}</Notice> : (
        <div className="grid gap-8">
          {view.link && <CopyLink label={t('link')} value={view.link} />}
          <Prejoin listenOnly={false} action={(chosen) => <>{error && <Notice tone="bad">{error}</Notice>}<Button loading={busy} onClick={() => void go(chosen)}>{t(open ? 'join' : view.phase === 'over' ? 'reopen' : 'open')}</Button></>}><p className="text-muted">{t(view.everyone ? 'everyoneText' : 'listenersText')}</p></Prejoin>
        </div>
      )}
    </div>
  );
}

export function HostPage({ id }: { id: string }) {
  const [mode] = useMode();
  const router = useRouter();
  const { data: me } = useMe();
  const query = useQuery({ queryKey: ['meeting', id], queryFn: () => api<HostMeeting>(`/meetings/${id}`), enabled: me?.state === 'ready', refetchOnWindowFocus: false, gcTime: 0 });
  useEffect(() => { if (me === null || (me && me.state !== 'ready')) router.replace(`/daxil-ol?next=${encodeURIComponent(`/otaq/gorus/${id}`)}`); }, [me, id, router]);
  return <main className="theme min-h-svh" style={themeStyle(mode)}>{me?.state === 'ready' ? <Loadable query={query}>{(view) => <Body initial={view} />}</Loadable> : <div className="p-6"><Loading /></div>}</main>;
}
