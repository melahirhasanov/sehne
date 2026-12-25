'use client';

import type { Reaction, RoomView, VideoEntry } from '@sehne/shared';
import { REACTIONS } from '@sehne/shared';
import { ConnectionQuality, DisconnectReason, type LocalParticipant, type Participant, type RemoteParticipant, Room, RoomEvent, Track } from 'livekit-client';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from '@/lib/form';

export type Media = { mic: boolean; camera: boolean; micId?: string; cameraId?: string };
export type VideoState = 'connecting' | 'on' | 'reconnecting' | 'elsewhere';
type Bubble = { sid: string; kind: Reaction };

const RETRY_MS = 3000;
const BUBBLE_MS = 5000;
const REDRAW = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ConnectionQualityChanged, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.ParticipantPermissionsChanged, RoomEvent.Reconnected, RoomEvent.MediaDevicesChanged] as const;

/** Bir vərəqin nömrəsi: səhifə yenilənəndə köhnə qoşulma otaqda kölgə kimi qalmır. */
function deviceId() {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  try {
    const saved = sessionStorage.getItem('sehne-device') ?? fresh();
    sessionStorage.setItem('sehne-device', saved);
    return saved;
  } catch {
    return fresh();
  }
}

export const isTeacher = (person: Participant) => {
  try {
    return (JSON.parse(person.metadata ?? '{}') as { teacher?: boolean }).teacher === true;
  } catch {
    return false;
  }
};
export const userOf = (person: Participant) => person.identity.split('_')[0]!;

/**
 * LiveKit otağına qoşulma. target dəyişəndə (kiçik qrup, geri çağırış) köhnə otaqdan çıxıb yenisinə girir.
 * Zəif internetdə keyfiyyət özü düşür (adaptiveStream, dynacast, simulcast).
 */
export function useVideo({ enter, target, initial, audioOnly, refresh }: { /** Otağın açarını alır. null: qapıda gözləmək lazımdır. Sabit funksiya olmalıdır */ enter: (device: string, target: number) => Promise<VideoEntry | null>; target: number; initial: Media; audioOnly: boolean; refresh: () => Promise<void> }) {
  const t = useTranslations('room.device');
  const say = useRef(t);
  useEffect(() => { say.current = t; });
  const [room, setRoom] = useState<Room | null>(null);
  const [state, setState] = useState<VideoState>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [, redraw] = useState(0);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [device] = useState(deviceId);
  const wants = useRef(initial);

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const next = new Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true, videoCaptureDefaults: { deviceId: wants.current.cameraId, resolution: { width: 1280, height: 720, frameRate: 24 } }, audioCaptureDefaults: { deviceId: wants.current.micId, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const bump = () => { if (!stopped) redraw((count) => count + 1); };
    const again = () => {
      retry = setTimeout(() => {
        void refresh();
        setAttempt((count) => count + 1);
      }, RETRY_MS);
    };
    for (const event of REDRAW) next.on(event, bump);
    next.on(RoomEvent.Reconnecting, () => { if (!stopped) setState('reconnecting'); });
    next.on(RoomEvent.Reconnected, () => { if (!stopped) setState('on'); });
    // Müəllim səssiz edibsə, növbəti otağa da səssiz girir.
    next.on(RoomEvent.TrackMuted, (track, person) => { if (person.isLocal && track.source === Track.Source.Microphone) wants.current.mic = false; });
    next.on(RoomEvent.DataReceived, (payload, person, _kind, topic) => {
      if (stopped || topic !== 'reaction' || !person) return;
      const kind = REACTIONS.find((item) => item === new TextDecoder().decode(payload.slice(0, 20)));
      if (kind) show({ sid: person.identity, kind });
    });
    next.on(RoomEvent.Disconnected, (reason) => {
      if (stopped) return;
      setRoom(null);
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) return setState('elsewhere');
      setState('reconnecting');
      void refresh();
      again();
    });
    const show = (bubble: Bubble) => {
      setBubbles((all) => [...all.filter((item) => item.sid !== bubble.sid), bubble]);
      setTimeout(() => setBubbles((all) => all.filter((item) => item !== bubble)), BUBBLE_MS);
    };
    const run = async () => {
      try {
        const entry = await enter(device, target);
        if (stopped) return;
        if (!entry) return void refresh();
        await next.connect(entry.url, entry.token);
        if (stopped) return void next.disconnect();
        setRoom(next);
        setState('on');
        setError(null);
        const { mic, camera } = wants.current;
        if (next.localParticipant.permissions?.canPublish === false) return;
        await next.localParticipant.setMicrophoneEnabled(mic).catch((reason: unknown) => setError(say.current(trouble(reason))));
        if (camera && !stopped) await next.localParticipant.setCameraEnabled(true).catch((reason: unknown) => setError(say.current(trouble(reason))));
      } catch (reason) {
        if (stopped) return;
        setState('reconnecting');
        setError(messageOf(reason));
        void refresh();
        again();
      }
    };
    void run();
    return () => {
      stopped = true;
      clearTimeout(retry);
      setRoom(null);
      setState('connecting');
      void next.disconnect();
    };
  }, [enter, target, attempt, device, refresh]);

  // "Yalnız səs": başqalarının kamerası heç yüklənmir, paylaşılan ekran qalır.
  useEffect(() => {
    for (const person of room?.remoteParticipants.values() ?? []) for (const publication of person.trackPublications.values()) {
      const wanted = publication.source !== Track.Source.Camera || !audioOnly;
      if (publication.isDesired !== wanted) publication.setSubscribed(wanted);
    }
  });

  const act = useCallback(async (kind: 'mic' | 'camera' | 'share', on: boolean) => {
    if (!room) return;
    setError(null);
    try {
      if (kind === 'mic') { await room.localParticipant.setMicrophoneEnabled(on); wants.current.mic = on; }
      if (kind === 'camera') { await room.localParticipant.setCameraEnabled(on); wants.current.camera = on; }
      if (kind === 'share') await room.localParticipant.setScreenShareEnabled(on, { audio: true, selfBrowserSurface: 'exclude' });
    } catch (reason) {
      // Ekran seçmə pəncərəsini bağlamaq xəta deyil.
      if (kind !== 'share' || !(reason instanceof DOMException && reason.name === 'NotAllowedError')) setError(say.current(trouble(reason)));
    }
    redraw((count) => count + 1);
  }, [room]);
  const react = useCallback(async (kind: Reaction) => {
    if (!room) return;
    const bubble = { sid: room.localParticipant.identity, kind };
    setBubbles((all) => [...all.filter((item) => item.sid !== bubble.sid), bubble]);
    setTimeout(() => setBubbles((all) => all.filter((item) => item !== bubble)), BUBBLE_MS);
    await room.localParticipant.publishData(new TextEncoder().encode(kind), { reliable: true, topic: 'reaction' }).catch(() => undefined);
  }, [room]);

  const people: Participant[] = room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];
  // Müəllim birinci, sonra özü, sonra adla: danışan dəyişəndə kafellər yerini dəyişmir.
  people.sort((a, b) => Number(isTeacher(b)) - Number(isTeacher(a)) || Number(b.isLocal) - Number(a.isLocal) || (a.name ?? '').localeCompare(b.name ?? '', 'az'));
  const sharing = people.find((person) => person.getTrackPublication(Track.Source.ScreenShare)?.track) ?? null;
  return { room, state, error, people, sharing, bubbles, act, react, weak: room?.localParticipant.connectionQuality === ConnectionQuality.Poor, rejoin: () => { setState('connecting'); setAttempt((count) => count + 1); } };
}
export type Video = ReturnType<typeof useVideo>;
export type { LocalParticipant, RemoteParticipant, RoomView };

function trouble(reason: unknown) {
  const name = reason instanceof Error ? reason.name : '';
  return name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'missing' : name === 'NotReadableError' ? 'busy' : 'failed';
}
