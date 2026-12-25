'use client';

import type { Reaction } from '@sehne/shared';
import { ConnectionQuality, type Participant, type RemoteTrack, Track } from 'livekit-client';
import { CircleHelp, Hand, Laugh, type LucideIcon, MicOff, PartyPopper, SignalLow, ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { isTeacher, userOf, type Video } from './use-video';

export const REACTION_ICONS: Record<Reaction, LucideIcon> = { clap: PartyPopper, like: ThumbsUp, laugh: Laugh, question: CircleHelp };

function Picture({ person, source, className }: { person: Participant; source: Track.Source; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = person.getTrackPublication(source)?.videoTrack;
  useEffect(() => {
    const element = video.current;
    if (!track || !element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <video ref={video} autoPlay playsInline muted className={className} />;
}

/** Səslər görünən hissədən asılı deyil: kafel gizlənəndə də eşidilir. */
export function Voices({ people }: { people: Participant[] }) {
  return <>{people.filter((person) => !person.isLocal).flatMap((person) => [Track.Source.Microphone, Track.Source.ScreenShareAudio].flatMap((source) => { const track = person.getTrackPublication(source)?.audioTrack; return track ? [<Voice key={`${person.sid}-${source}`} track={track as RemoteTrack} />] : []; }))}</>;
}
function Voice({ track }: { track: RemoteTrack }) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <audio ref={audio} autoPlay />;
}

function Tile({ person, hand, reaction, small }: { person: Participant; hand: boolean; reaction: Reaction | undefined; small?: boolean }) {
  const t = useTranslations('room');
  const camera = person.getTrackPublication(Track.Source.Camera);
  const seen = Boolean(camera?.videoTrack) && !camera!.isMuted;
  const Icon = reaction && REACTION_ICONS[reaction];
  const name = person.name || t('someone');
  return (
    <li className={cn('relative grid min-h-0 place-items-center overflow-hidden border-2 bg-surface', person.isSpeaking ? 'border-accent' : 'border-line', small ? 'h-24 w-36 shrink-0 sm:h-28 sm:w-44' : 'aspect-video w-full')}>
      {seen ? <Picture person={person} source={Track.Source.Camera} className={cn('absolute inset-0 size-full object-cover', person.isLocal && '-scale-x-100')} /> : <span aria-hidden className={cn('display', small ? 'text-3xl' : 'text-6xl')}>{name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}</span>}
      <p className="absolute right-0 bottom-0 left-0 flex items-center gap-1.5 bg-bg/90 px-2 py-1 text-sm font-medium">
        {!person.isMicrophoneEnabled && <MicOff role="img" aria-label={t('micOff')} className="size-4 shrink-0" />}
        <span className="min-w-0 truncate" title={name}>{name}{person.isLocal && ` (${t('you')})`}</span>
        {isTeacher(person) && !small && <span className="shrink-0 text-muted">{t('teacher')}</span>}
        {person.isSpeaking && <span className="sr-only">{t('speaking')}</span>}
        {person.connectionQuality === ConnectionQuality.Poor && <SignalLow role="img" aria-label={t('weak')} className="ml-auto size-4 shrink-0 text-warn" />}
      </p>
      {(hand || Icon) && <span className="absolute top-2 left-2 flex gap-1.5">{hand && <span className="bg-accent p-1.5 text-on-accent"><Hand role="img" aria-label={t('handUp')} className="size-5" /></span>}{Icon && <span role="status" className="bg-ink p-1.5 text-bg"><Icon role="img" aria-label={t(`reactions.${reaction}`)} className="size-5" /></span>}</span>}
    </li>
  );
}

export function Tiles({ video, hands, strip }: { video: Video; hands: Set<string>; strip?: boolean }) {
  const t = useTranslations('room');
  const count = video.people.length;
  const columns = count <= 1 ? 'max-w-4xl' : count <= 4 ? 'sm:grid-cols-2 max-w-6xl' : count <= 9 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4';
  return (
    <ul tabIndex={0} aria-label={t('people')} className={strip ? 'flex shrink-0 gap-2 overflow-x-auto p-2' : cn('mx-auto grid w-full gap-2 p-2 sm:p-4', columns)}>
      {video.people.map((person) => <Tile key={person.identity} person={person} small={strip} hand={hands.has(userOf(person))} reaction={video.bubbles.find((item) => item.sid === person.identity)?.kind} />)}
    </ul>
  );
}
export function SharedScreen({ person }: { person: Participant }) {
  const t = useTranslations('room');
  return <figure className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto]">{person.isLocal ? <p className="grid place-items-center p-6 text-center text-xl font-semibold">{t('youShare')}</p> : <Picture person={person} source={Track.Source.ScreenShare} className="size-full object-contain" />}<figcaption className="p-2 text-center text-muted">{t('sharedBy', { name: person.name || t('someone') })}</figcaption></figure>;
}
