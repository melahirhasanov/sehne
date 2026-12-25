'use client';

import type { RoomView } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useMode } from '@/lib/mode';
import { useMe } from '@/lib/session';
import { themeStyle } from '@/lib/theme';
import { useDates } from '@/lib/use-dates';
import { useLive } from '@/lib/use-live';
import { BackLink } from '../admin/form-parts';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Loadable, Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Prejoin } from './prejoin';
import type { Media } from './use-video';

const LiveRoom = dynamic(() => import('./live-room'), { ssr: false, loading: () => <div className="p-6"><Loading /></div> });

function Enter({ view, refresh, onJoin }: { view: RoomView; refresh: () => Promise<void>; onJoin: (media: Media) => void }) {
  const t = useTranslations('room');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const teacher = view.role === 'teacher';
  const go = async (media: Media) => {
    setBusy(true);
    setError(null);
    try {
      if (teacher && view.phase === 'ready') {
        await api(`/teacher/lessons/${view.lesson.id}/room/open`, { method: 'POST' });
        await refresh();
      }
      onJoin(media);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <Prejoin listenOnly={view.listenOnly} action={(media) => <>{error && <Notice tone="bad">{error}</Notice>}<Button loading={busy} onClick={() => void go(media)}>{t(teacher && view.phase === 'ready' ? 'openRoom' : 'join')}</Button></>}>
      {!teacher && <p className="text-muted">{t(view.recording ? 'recordingNow' : 'mayRecord')}</p>}
    </Prejoin>
  );
}

/** Şagird qapıda gözləyir. Gəldiyi vaxt serverdə qeyd olunur, ona görə gözləmə gecikmə sayılmır. */
function Waiting({ view }: { view: RoomView }) {
  const t = useTranslations('room');
  const { id } = view.lesson;
  const { gate, phase } = view;
  useEffect(() => { void api(`/lessons/${id}/room/enter`, { method: 'POST', body: { device: '00000000' } }).catch(() => undefined); }, [id, gate, phase]);
  const kind = phase === 'ready' ? 'teacher' : (gate ?? 'teacher');
  return <div role="status" className="max-w-2xl"><h1 className="text-4xl sm:text-5xl">{t(`gate.${kind}`)}</h1><p className="mt-4 text-lg text-muted">{t(`gateText.${kind}`)}</p></div>;
}

function Body({ initial }: { initial: RoomView }) {
  const t = useTranslations('room');
  const { weekday, range } = useDates();
  const { lesson } = initial;
  const { data: view, stale, refresh } = useLive<RoomView>(`lesson:${lesson.id}`, useCallback(() => api(`/lessons/${lesson.id}/room`), [lesson.id]), initial, 300);
  const [media, setMedia] = useState<Media | null>(null);
  const home = `/${view.role === 'teacher' ? 'muellim' : 'sagird'}/ders/${lesson.id}`;
  const teacher = view.role === 'teacher';
  if (media && view.phase === 'open' && !view.gate) return <LiveRoom view={view} refresh={refresh} media={media} stale={stale} />;
  const frame = (children: ReactNode) => <div className="mx-auto max-w-6xl px-5 py-8 sm:px-10 lg:py-12"><BackLink href={home}>{t('toLesson')}</BackLink>{children}</div>;
  if (view.phase !== 'open' && view.phase !== 'ready') return frame(<><PageHead title={t(`phase.${view.phase}`)} text={t(`phaseText.${view.phase}`)} /><Button asChild variant="secondary"><a href={home}>{t('toLesson')}</a></Button></>);
  if (media && !teacher) return frame(<Waiting view={view} />);
  return frame(<><PageHead title={lesson.topic || t('lesson')} text={`${lesson.group.name}. ${weekday(lesson.startsAt)}, ${range(lesson.startsAt, lesson.endsAt)}`} /><Enter key={view.phase} view={view} refresh={refresh} onJoin={setMedia} /></>);
}

/** Otaq bütün ekranı tutur, ona görə yan menyusu yoxdur. Kimin girə biləcəyini API həll edir. */
export function RoomPage({ id }: { id: string }) {
  const [mode] = useMode();
  const router = useRouter();
  const { data: me } = useMe();
  const query = useQuery({ queryKey: ['room', id], queryFn: () => api<RoomView>(`/lessons/${id}/room`), enabled: me?.state === 'ready', refetchOnWindowFocus: false, gcTime: 0 });
  useEffect(() => { if (me === null || (me && me.state !== 'ready')) router.replace(`/daxil-ol?next=${encodeURIComponent(`/otaq/${id}`)}`); }, [me, id, router]);
  return <main className="theme min-h-svh" style={themeStyle(mode)}>{me?.state === 'ready' ? <Loadable query={query}>{(view) => <Body initial={view} />}</Loadable> : <div className="p-6"><Loading /></div>}</main>;
}
