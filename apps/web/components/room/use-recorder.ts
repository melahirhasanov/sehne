'use client';

import { RECORD_CHUNK_SECONDS } from '@sehne/shared';
import { type Room, RoomEvent, Track } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from '@/lib/api';
import { messageOf } from '@/lib/form';

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && TYPES.some((type) => MediaRecorder.isTypeSupported(type));
type Running = { id: string; stop: () => Promise<void>; voice: (track: MediaStreamTrack | undefined) => void };

/**
 * Yazı müəllimin brauzerində aparılır: dərsin vərəqi, onun səsi və müəllimin mikrofonu birləşir.
 * Hər 5 saniyədən bir hissə serverə gedir, internet kəsiləndə hissələr növbədə gözləyir.
 */
export function useRecorder(lessonId: string, room: Room | null) {
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<Running | null>(null);
  const live = useRef(room);

  const voiceOf = (from: Room | null) => from?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
  // Kiçik qrupa keçəndə və ya mikrofon sonradan açılanda müəllimin səsi yazıya yenidən qoşulur.
  useEffect(() => {
    live.current = room;
    const connect = () => running.current?.voice(voiceOf(room));
    connect();
    room?.on(RoomEvent.LocalTrackPublished, connect);
    return () => void room?.off(RoomEvent.LocalTrackPublished, connect);
  }, [room]);

  const start = useCallback(async () => {
    setError(null);
    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15, displaySurface: 'browser' }, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' } as DisplayMediaStreamOptions);
    } catch {
      return; // Seçim pəncərəsi bağlanıb.
    }
    setBusy(true);
    const release = () => screen.getTracks().forEach((track) => track.stop());
    try {
      const { id } = await api<{ id: string }>(`/teacher/lessons/${lessonId}/recordings`, { method: 'POST' });
      const context = new AudioContext();
      const mix = context.createMediaStreamDestination();
      if (screen.getAudioTracks().length) context.createMediaStreamSource(new MediaStream(screen.getAudioTracks())).connect(mix);
      let mine: MediaStreamAudioSourceNode | undefined;
      const voice = (track: MediaStreamTrack | undefined) => {
        mine?.disconnect();
        mine = track && context.createMediaStreamSource(new MediaStream([track]));
        mine?.connect(mix);
      };
      const recorder = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...mix.stream.getAudioTracks()]), { mimeType: TYPES.find((type) => MediaRecorder.isTypeSupported(type)), videoBitsPerSecond: 900_000, audioBitsPerSecond: 64_000, videoKeyFrameIntervalDuration: RECORD_CHUNK_SECONDS * 1000 } as MediaRecorderOptions);
      let index = 0;
      let ended = false;
      let queue = Promise.resolve();
      const send = async (data: Blob) => {
        const mineIndex = index++;
        for (let attempt = 0; !ended; attempt++) {
          const body = new FormData();
          body.append('file', data, 'hisse.webm');
          try {
            return await api(`/teacher/recordings/${id}/chunks/${mineIndex}`, { method: 'POST', body });
          } catch (reason) {
            // İnternet kəsilibsə gözləyirik. Server hissəni rədd edibsə, təkrarın mənası yoxdur.
            if (reason instanceof ApiFailure && reason.status >= 400 && reason.status < 500 && reason.status !== 429) {
              ended = true;
              setError(messageOf(reason));
              void stop();
              return;
            }
            await new Promise((done) => setTimeout(done, Math.min(10_000, 1000 * (attempt + 1))));
          }
        }
      };
      recorder.ondataavailable = ({ data }) => { if (data.size) queue = queue.then(() => send(data)); };
      const finished = new Promise<void>((done) => { recorder.onstop = () => done(); });
      let stopping: Promise<void> | undefined;
      const stop = () => (stopping ??= (async () => {
        if (recorder.state !== 'inactive') recorder.stop();
        await finished;
        release();
        await queue;
        void context.close();
        await api(`/teacher/recordings/${id}/stop`, { method: 'POST' }).catch((reason: unknown) => setError(messageOf(reason)));
        running.current = null;
        setActive(false);
      })());
      // Brauzerin öz "paylaşımı dayandır" düyməsi də yazını bitirir.
      screen.getVideoTracks()[0]!.onended = () => void stop();
      running.current = { id, stop, voice };
      voice(voiceOf(live.current));
      recorder.start(RECORD_CHUNK_SECONDS * 1000);
      setActive(true);
    } catch (reason) {
      release();
      setError(messageOf(reason));
    }
    setBusy(false);
  }, [lessonId]);
  const stop = useCallback(async () => {
    setBusy(true);
    await running.current?.stop();
    setBusy(false);
  }, []);

  // Səhifə bağlananda son hissə itə bilər: brauzer xəbərdarlıq edir.
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
  useEffect(() => () => void running.current?.stop(), []);
  return { active, busy, error, start, stop };
}
export type Recorder = ReturnType<typeof useRecorder>;
