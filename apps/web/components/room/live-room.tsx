'use client';

import { type ChatMessage, type RoomEntry, type RoomView } from '@sehne/shared';
import { Circle, Hand, LogOut, MessageSquare, Mic, MicOff, MonitorUp, Settings2, Users, Video as Camera, VideoOff, Volume2, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { messageOf } from '@/lib/form';
import { useLive } from '@/lib/use-live';
import { LiveBoard, LivePlay } from '../quiz/live';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Chat, People, PollCard, type Send, Tools } from './panels';
import { Control, Reactions } from './controls';
import { SharedScreen, Tiles, Voices } from './stage';
import { useRecorder } from './use-recorder';
import { type Media, useVideo } from './use-video';

const Board = dynamic(() => import('./board'), { ssr: false, loading: () => <div className="p-6"><Loading /></div> });
type Main = 'people' | 'board' | 'screen' | 'quiz';
type Side = 'chat' | 'people' | 'tools';

/** Şagird quizə dərsdən çıxmadan qoşulur. */
function JoinQuiz({ id }: { id: string }) {
  const t = useTranslations('room');
  const [state, setState] = useState<'joining' | 'in' | string>('joining');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    void api(`/student/quizzes/${id}/attempts`, { method: 'POST' }).then(() => { if (!stopped) setState('in'); }, (reason: unknown) => { if (!stopped) setState(messageOf(reason)); });
    return () => { stopped = true; };
  }, [id, attempt]);
  if (state === 'joining') return <Loading />;
  if (state === 'in') return <LivePlay id={id} embedded />;
  return <div className="grid justify-items-start gap-4"><Notice>{state}</Notice><Button variant="secondary" onClick={() => { setState('joining'); setAttempt(attempt + 1); }}>{t('tryAgain')}</Button></div>;
}

export default function LiveRoom({ view, refresh, media, stale }: { view: RoomView; refresh: () => Promise<void>; media: Media; stale: boolean }) {
  const t = useTranslations('room');
  const router = useRouter();
  const { lesson, role, settings, quiz } = view;
  const teacher = role === 'teacher';
  const [visit, setVisit] = useState(0);
  // Müəllim otağı özü seçir, şagirdi isə server yerləşdirir.
  const place = teacher ? (visit <= view.breakouts ? visit : 0) : view.room;
  const [audioOnly, setAudioOnly] = useState(false);
  const enter = useCallback(async (device: string, room: number) => {
    const entry = await api<RoomEntry>(`/lessons/${lesson.id}/room/enter`, { method: 'POST', body: { device, room } });
    return entry.gate ? null : entry;
  }, [lesson.id]);
  const video = useVideo({ enter, target: place, initial: media, audioOnly, refresh });
  const recorder = useRecorder(lesson.id, video.room);
  const chat = useLive<ChatMessage[]>(`lesson:${lesson.id}:chat`, () => api(`/lessons/${lesson.id}/room/chat?room=${place}`), []);
  const { refresh: reloadChat } = chat;
  const [side, setSide] = useState<Side | null>(null);
  const [read, setRead] = useState(0);
  const [handError, setHandError] = useState<string | null>(null);
  useEffect(() => { void reloadChat(); }, [place, reloadChat]);

  const newest = chat.data.at(-1)?.id ?? 0;
  if (side === 'chat' && newest > read) setRead(newest);
  const unread = chat.data.filter((message) => message.id > read && !message.mine).length;

  // Quiz, ekran və ya lövhə açılanda səhnə ona keçir. Sonra hər kəs özü başqa görünüş seçə bilər.
  const wanted: Main = quiz ? 'quiz' : video.sharing ? 'screen' : settings.board ? 'board' : 'people';
  const [pick, setPick] = useState<{ main: Main; from: Main } | null>(null);
  const views: Main[] = ['people', 'board', ...(video.sharing ? ['screen' as const] : []), ...(quiz ? ['quiz' as const] : [])];
  const main = pick && pick.from === wanted && views.includes(pick.main) ? pick.main : wanted;

  const send: Send = async (path, body, method = 'POST') => { await api(path, { method, body }); await refresh(); };
  const hand = () => { setHandError(null); void send(`/lessons/${lesson.id}/room/hand`, { up: !view.myHand }).catch((reason: unknown) => setHandError(messageOf(reason))); };
  const close = async () => {
    await recorder.stop();
    await api(`/teacher/lessons/${lesson.id}/room/close`, { method: 'POST' });
    router.push(`/muellim/ders/${lesson.id}`);
  };
  const leave = async () => {
    await recorder.stop();
    router.push(`/${teacher ? 'muellim' : 'sagird'}/ders/${lesson.id}`);
  };
  const local = video.room?.localParticipant;
  const silenced = view.listenOnly || local?.permissions?.canPublish === false;
  const waiting = view.people.filter((person) => person.waiting).length;
  const hands = new Set(view.hands.map((item) => item.id));
  const toggle = (next: Side) => setSide(side === next ? null : next);
  const panels: Record<Side, ReactNode> = {
    chat: <Chat key={place} id={lesson.id} room={place} messages={chat.data} stale={chat.stale} refresh={reloadChat} />,
    people: <People view={view} send={send} video={video} />,
    tools: <Tools view={view} send={send} place={place} onPlace={setVisit} recorder={recorder} />,
  };

  if (video.state === 'elsewhere') return <div className="grid justify-items-start gap-5 p-6"><h1 className="text-4xl">{t('elsewhere')}</h1><p className="text-lg">{t('elsewhereText')}</p><Button onClick={video.rejoin}>{t('joinHere')}</Button></div>;
  return (
    <div className="grid h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto]">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line px-4 py-2">
        <div className="min-w-0"><h1 className="truncate font-body text-lg font-semibold tracking-normal [font-stretch:normal]" title={lesson.topic}>{lesson.topic || t('lesson')}</h1><p className="text-sm text-muted">{lesson.group.name}{view.breakouts > 0 && `. ${place ? t('room', { number: place }) : t('mainRoom')}`}</p></div>
        <div className="flex flex-wrap items-center">
          <p role="status">{view.recording && <span className="mr-4 inline-flex items-center gap-2 font-semibold"><Circle aria-hidden className="size-3.5 fill-bad text-bad" />{t('isRecording')}</span>}</p>
          <nav aria-label={t('viewLabel')} className="-ml-3 flex sm:ml-0">{views.map((item) => <button key={item} type="button" aria-pressed={main === item} className="min-h-11 border-b-3 border-transparent px-3 font-medium hover:underline aria-pressed:border-accent aria-pressed:font-bold" onClick={() => setPick({ main: item, from: wanted })}>{t(`views.${item}`)}</button>)}</nav>
        </div>
      </header>

      <div className="relative flex min-h-0">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div aria-live="polite">
            {video.state === 'connecting' && <Notice className="m-2">{t('connecting')}</Notice>}
            {video.state === 'reconnecting' && <Notice tone="bad" className="m-2">{t('reconnecting')}</Notice>}
            {stale && video.state === 'on' && <Notice tone="bad" className="m-2">{t('stale')}</Notice>}
            {(video.error ?? handError) && video.state === 'on' && <Notice tone="bad" className="m-2">{video.error ?? handError}</Notice>}
            {silenced && <Notice className="m-2">{t('listenOnly')}</Notice>}
          </div>
          {video.weak && !audioOnly && <div className="flex flex-wrap items-center gap-3 p-2"><p className="font-medium">{t('weakText')}</p><Button variant="secondary" onClick={() => { setAudioOnly(true); void video.act('camera', false); }}>{t('audioOnly')}</Button></div>}
          {video.room && !video.room.canPlaybackAudio && <div className="p-2"><Button onClick={() => void video.room?.startAudio()}><Volume2 aria-hidden className="size-5" />{t('enableSound')}</Button></div>}
          {main !== 'people' && <Tiles strip video={video} hands={hands} />}
          <div className={cn('min-h-0 flex-1', main === 'people' || main === 'quiz' ? 'overflow-y-auto' : 'overflow-hidden')}>
            {view.poll && <PollCard key={view.poll.id} poll={view.poll} view={view} send={send} />}
            {main === 'people' && <Tiles video={video} hands={hands} />}
            {main === 'screen' && video.sharing && <SharedScreen person={video.sharing} />}
            {main === 'board' && <Board key={place} id={lesson.id} room={place} writable={teacher || settings.studentDraw} />}
            {main === 'quiz' && quiz && <div className="mx-auto max-w-5xl p-4 sm:p-6">{teacher ? <LiveBoard id={quiz.id} embedded /> : <JoinQuiz key={quiz.id} id={quiz.id} />}</div>}
          </div>
        </div>
        {side && (
          <aside aria-label={t(side)} className="absolute inset-0 z-10 grid min-h-0 grid-rows-[auto_minmax(0,1fr)] bg-bg lg:static lg:w-96 lg:shrink-0 lg:border-l lg:border-line">
            <div className="flex items-center justify-between border-b border-line pl-4"><h2 className="text-2xl">{t(side)}</h2><button type="button" aria-label={t('closePanel')} className="grid size-12 place-items-center hover:bg-surface" onClick={() => setSide(null)}><X aria-hidden className="size-5" /></button></div>
            <div tabIndex={side === 'chat' ? undefined : 0} className={cn('min-h-0', side === 'chat' ? '' : 'overflow-y-auto')}>{panels[side]}</div>
          </aside>
        )}
      </div>
      <Voices people={video.people} />

      <footer className="flex flex-wrap items-center justify-center gap-1 border-t border-line p-1.5">
        <Control label={t('mic')} on={local?.isMicrophoneEnabled} aria-pressed={Boolean(local?.isMicrophoneEnabled)} disabled={!local || silenced} onClick={() => void video.act('mic', !local?.isMicrophoneEnabled)}>{local?.isMicrophoneEnabled ? <Mic aria-hidden className="size-6" /> : <MicOff aria-hidden className="size-6" />}</Control>
        <Control label={t('camera')} on={local?.isCameraEnabled} aria-pressed={Boolean(local?.isCameraEnabled)} disabled={!local || silenced || audioOnly} onClick={() => void video.act('camera', !local?.isCameraEnabled)}>{local?.isCameraEnabled ? <Camera aria-hidden className="size-6" /> : <VideoOff aria-hidden className="size-6" />}</Control>
        {(teacher || settings.studentShare) && !silenced && <Control label={t('share')} on={local?.isScreenShareEnabled} aria-pressed={Boolean(local?.isScreenShareEnabled)} disabled={!local} className="hidden sm:inline-flex" onClick={() => void video.act('share', !local?.isScreenShareEnabled)}><MonitorUp aria-hidden className="size-6" /></Control>}
        {!teacher && <Control label={t('hand')} on={view.myHand} aria-pressed={view.myHand} onClick={hand}><Hand aria-hidden className="size-6" /></Control>}
        <Reactions onPick={(kind) => void video.react(kind)} />
        <Control label={t('audioOnlyShort')} on={audioOnly} aria-pressed={audioOnly} onClick={() => { setAudioOnly(!audioOnly); if (!audioOnly && local?.isCameraEnabled) void video.act('camera', false); }}><Volume2 aria-hidden className="size-6" /></Control>
        <Control label={t('chat')} on={side === 'chat'} aria-pressed={side === 'chat'} badge={side === 'chat' ? 0 : unread} onClick={() => toggle('chat')}><MessageSquare aria-hidden className="size-6" /></Control>
        <Control label={t('people')} on={side === 'people'} aria-pressed={side === 'people'} badge={teacher ? waiting + view.hands.length : 0} onClick={() => toggle('people')}><Users aria-hidden className="size-6" /></Control>
        {teacher && <Control label={t('tools')} on={side === 'tools'} aria-pressed={side === 'tools'} onClick={() => toggle('tools')}><Settings2 aria-hidden className="size-6" /></Control>}
        <Control label={t('leave')} onClick={() => void leave()}><LogOut aria-hidden className="size-6" /></Control>
        {teacher && <Confirm label={t('end')} title={t('endTitle')} text={t('endText')} action={close} />}
      </footer>
    </div>
  );
}
