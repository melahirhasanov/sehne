'use client';

import type { MeetingMessageRow, StageView, VideoEntry } from '@sehne/shared';
import { Track } from 'livekit-client';
import { Hand, LogOut, MessageCircleQuestion, MessageSquare, Mic, MicOff, MonitorUp, Users, Video as Camera, VideoOff, Volume2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { StagePage } from '../live/stage-page';
import { Control, Reactions } from '../room/controls';
import { SharedScreen, Tiles, Voices } from '../room/stage';
import { isTeacher, type Media, useVideo, type Video } from '../room/use-video';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';
import { MeetChat } from './chat';

type Side = 'chat' | 'people' | 'stage';
/** Böyük seminarda yüzlərlə boş kafel göstərmirik: səhnədə yalnız danışa bilənlər var. */
const MAX_TILES = 24;
const onStage = (person: Video['people'][number]) => isTeacher(person) || Boolean(person.permissions?.canPublish);

function StagePanel({ slug }: { slug: string }) {
  const locale = useLocale();
  const [stage, setStage] = useState<StageView | null>(null);
  useEffect(() => { void api<StageView>(`/events/${encodeURIComponent(slug)}/live?lang=${locale}`).then(setStage, () => undefined); }, [slug, locale]);
  return stage && <StagePage embedded slug={slug} initial={stage} />;
}

type Props = {
  title: string;
  /** Sabit funksiya: dəyişsə, otağa yenidən qoşulur */
  enter: (device: string, target: number) => Promise<VideoEntry | null>;
  refresh: () => Promise<void>;
  media: Media;
  stale: boolean;
  canSpeak: boolean;
  canShare: boolean;
  /** Tədbirin sual və səsvermə səhifəsi */
  stage: string | null;
  messages: MeetingMessageRow[];
  onSay: (text: string) => Promise<void>;
  hands: Set<string>;
  hand?: { up: boolean; toggle: () => void };
  people?: { badge: number; panel: (video: Video) => ReactNode };
  notice?: ReactNode;
  onLeave: () => void;
  end?: ReactNode;
};

/** Aparıcının və qonağın ortaq otağı. Fərq yalnız əlavə düymələrdədir. */
export default function CallRoom({ title, enter, refresh, media, stale, canSpeak, canShare, stage, messages, onSay, hands, hand, people, notice, onLeave, end }: Props) {
  const t = useTranslations('room');
  const meet = useTranslations('meet');
  const [audioOnly, setAudioOnly] = useState(false);
  const video = useVideo({ enter, target: 0, initial: media, audioOnly, refresh });
  const [side, setSide] = useState<Side | null>(null);
  const [read, setRead] = useState(() => messages.at(-1)?.id ?? 0);
  const newest = messages.at(-1)?.id ?? 0;
  if (side === 'chat' && newest > read) setRead(newest);
  const unread = messages.filter((message) => message.id > read && !message.mine).length;
  const local = video.room?.localParticipant;
  const silenced = !canSpeak || local?.permissions?.canPublish === false;
  const talkers = video.people.filter(onStage).slice(0, MAX_TILES);
  const listeners = video.people.length - talkers.length;
  const shown = { ...video, people: talkers };
  const invited = Boolean(hand) && canSpeak && !media.mic && !silenced && !local?.isMicrophoneEnabled && !local?.getTrackPublication(Track.Source.Microphone);
  const toggle = (next: Side) => setSide(side === next ? null : next);
  const names: Record<Side, string> = { chat: t('chat'), people: t('people'), stage: meet('stage') };

  if (video.state === 'elsewhere') return <div className="grid justify-items-start gap-5 p-6"><h1 className="text-4xl">{t('elsewhere')}</h1><p className="text-lg">{t('elsewhereText')}</p><Button onClick={video.rejoin}>{t('joinHere')}</Button></div>;
  return (
    <div className="grid h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto]">
      <header className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line px-4 py-2.5"><h1 className="min-w-0 truncate font-body text-lg font-semibold tracking-normal [font-stretch:normal]" title={title}>{title}</h1>{video.state === 'on' && listeners > 0 && <p className="text-muted">{meet('listeners', { count: listeners })}</p>}</header>
      <div className="relative flex min-h-0">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div aria-live="polite">
            {video.state === 'connecting' && <Notice className="m-2">{t('connecting')}</Notice>}
            {video.state === 'reconnecting' && <Notice tone="bad" className="m-2">{t('reconnecting')}</Notice>}
            {stale && video.state === 'on' && <Notice tone="bad" className="m-2">{t('stale')}</Notice>}
            {video.error && video.state === 'on' && <Notice tone="bad" className="m-2">{video.error}</Notice>}
            {invited && <Notice className="m-2">{meet('invited')}</Notice>}
            {notice}
          </div>
          {video.weak && !audioOnly && <div className="flex flex-wrap items-center gap-3 p-2"><p className="font-medium">{t('weakText')}</p><Button variant="secondary" onClick={() => { setAudioOnly(true); void video.act('camera', false); }}>{t('audioOnly')}</Button></div>}
          {video.room && !video.room.canPlaybackAudio && <div className="p-2"><Button onClick={() => void video.room?.startAudio()}><Volume2 aria-hidden className="size-5" />{t('enableSound')}</Button></div>}
          {video.sharing && talkers.length > 0 && <Tiles strip video={shown} hands={hands} />}
          <div className={cn('min-h-0 flex-1', video.sharing ? 'overflow-hidden' : 'overflow-y-auto')}>{video.sharing ? <SharedScreen person={video.sharing} /> : talkers.length ? <Tiles video={shown} hands={hands} /> : video.state === 'on' && <p className="grid h-full place-items-center p-6 text-center text-xl text-muted">{meet('noVideo')}</p>}</div>
        </div>
        {side && (
          <aside aria-label={names[side]} className="absolute inset-0 z-10 grid min-h-0 grid-rows-[auto_minmax(0,1fr)] bg-bg lg:static lg:w-96 lg:shrink-0 lg:border-l lg:border-line">
            <div className="flex items-center justify-between border-b border-line pl-4"><h2 className="text-2xl">{names[side]}</h2><button type="button" aria-label={t('closePanel')} className="grid size-12 place-items-center hover:bg-surface" onClick={() => setSide(null)}><X aria-hidden className="size-5" /></button></div>
            <div tabIndex={side === 'chat' ? undefined : 0} className={cn('min-h-0', side !== 'chat' && 'overflow-y-auto')}>{side === 'chat' ? <MeetChat messages={messages} onSend={onSay} /> : side === 'stage' ? <StagePanel slug={stage!.split('/')[2]!} /> : people?.panel(video)}</div>
          </aside>
        )}
      </div>
      <Voices people={video.people} />
      <footer className="flex flex-wrap items-center justify-center gap-1 border-t border-line p-1.5">
        {!silenced && <Control label={t('mic')} on={local?.isMicrophoneEnabled} aria-pressed={Boolean(local?.isMicrophoneEnabled)} disabled={!local} onClick={() => void video.act('mic', !local?.isMicrophoneEnabled)}>{local?.isMicrophoneEnabled ? <Mic aria-hidden className="size-6" /> : <MicOff aria-hidden className="size-6" />}</Control>}
        {!silenced && <Control label={t('camera')} on={local?.isCameraEnabled} aria-pressed={Boolean(local?.isCameraEnabled)} disabled={!local || audioOnly} onClick={() => void video.act('camera', !local?.isCameraEnabled)}>{local?.isCameraEnabled ? <Camera aria-hidden className="size-6" /> : <VideoOff aria-hidden className="size-6" />}</Control>}
        {canShare && !silenced && <Control label={t('share')} on={local?.isScreenShareEnabled} aria-pressed={Boolean(local?.isScreenShareEnabled)} disabled={!local} className="hidden sm:inline-flex" onClick={() => void video.act('share', !local?.isScreenShareEnabled)}><MonitorUp aria-hidden className="size-6" /></Control>}
        {hand && <Control label={t('hand')} on={hand.up} aria-pressed={hand.up} onClick={hand.toggle}><Hand aria-hidden className="size-6" /></Control>}
        <Reactions onPick={(kind) => void video.react(kind)} />
        <Control label={t('audioOnlyShort')} on={audioOnly} aria-pressed={audioOnly} onClick={() => { setAudioOnly(!audioOnly); if (!audioOnly && local?.isCameraEnabled) void video.act('camera', false); }}><Volume2 aria-hidden className="size-6" /></Control>
        <Control label={t('chat')} on={side === 'chat'} aria-pressed={side === 'chat'} badge={side === 'chat' ? 0 : unread} onClick={() => toggle('chat')}><MessageSquare aria-hidden className="size-6" /></Control>
        {people && <Control label={t('people')} on={side === 'people'} aria-pressed={side === 'people'} badge={people.badge} onClick={() => toggle('people')}><Users aria-hidden className="size-6" /></Control>}
        {stage && <Control label={meet('stage')} on={side === 'stage'} aria-pressed={side === 'stage'} onClick={() => toggle('stage')}><MessageCircleQuestion aria-hidden className="size-6" /></Control>}
        <Control label={t('leave')} onClick={onLeave}><LogOut aria-hidden className="size-6" /></Control>
        {end}
      </footer>
    </div>
  );
}
