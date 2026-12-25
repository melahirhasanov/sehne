'use client';

import { Mic, MicOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { SelectField } from '../ui/field';
import { Notice } from '../ui/notice';
import type { Media } from './use-video';

type Trouble = 'denied' | 'missing' | 'insecure' | null;

/** Mikrofonun səviyyəsi: danışanda xətt uzanırsa, səs gəlir. */
function Level({ stream }: { stream: MediaStream }) {
  const t = useTranslations('room');
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!stream.getAudioTracks().length) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      const loud = Math.min(1, Math.max(...data.map((value) => Math.abs(value - 128))) / 50);
      if (bar.current) bar.current.style.transform = `scaleX(${loud})`;
    }, 80);
    return () => {
      clearInterval(timer);
      void context.close();
    };
  }, [stream]);
  return <div className="grid gap-1.5"><p className="text-muted">{t('levelHint')}</p><div aria-hidden className="h-3 border border-line"><div ref={bar} className="h-full origin-left scale-x-0 bg-accent" /></div></div>;
}

function beep() {
  const context = new AudioContext();
  const tone = context.createOscillator();
  const volume = context.createGain();
  volume.gain.setValueAtTime(0.2, context.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.8);
  tone.frequency.value = 660;
  tone.connect(volume).connect(context.destination);
  tone.start();
  tone.stop(context.currentTime + 0.8);
  tone.onended = () => void context.close();
}

export function Prejoin({ listenOnly, children, action }: { listenOnly: boolean; children?: ReactNode; action: (media: Media) => ReactNode }) {
  const t = useTranslations('room');
  const [media, setMedia] = useState<Media>({ mic: true, camera: true });
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const video = useRef<HTMLVideoElement>(null);
  const { camera, cameraId, micId } = media;

  useEffect(() => {
    if (listenOnly) return;
    let stopped = false;
    let opened: MediaStream | null = null;
    const run = async () => {
      if (!navigator.mediaDevices) return setTrouble('insecure');
      const audio = { deviceId: micId };
      try {
        // Kamera yoxdursa, mikrofonla davam edir.
        opened = await navigator.mediaDevices.getUserMedia({ audio, video: camera && { deviceId: cameraId, width: { ideal: 1280 } } }).catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'NotAllowedError') throw error;
          return navigator.mediaDevices.getUserMedia({ audio });
        });
        if (stopped) return opened.getTracks().forEach((track) => track.stop());
        setStream(opened);
        setTrouble(null);
        setDevices(await navigator.mediaDevices.enumerateDevices());
      } catch (error) {
        if (!stopped) setTrouble(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'missing');
      }
    };
    void run();
    return () => {
      stopped = true;
      setStream(null);
      opened?.getTracks().forEach((track) => track.stop());
    };
  }, [listenOnly, camera, cameraId, micId]);
  useEffect(() => { if (video.current) video.current.srcObject = stream; }, [stream]);

  const cameras = devices.filter((item) => item.kind === 'videoinput' && item.deviceId);
  const mics = devices.filter((item) => item.kind === 'audioinput' && item.deviceId);
  const seen = camera && Boolean(stream?.getVideoTracks().length);
  // Kamera hələ açılırkən basmaq da olar: yalnız kamerası olmayan kamerasız girir.
  const chosen = { ...media, mic: media.mic && !trouble && !listenOnly, camera: camera && !trouble && !listenOnly && (!stream || seen) };
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="relative grid aspect-video place-items-center overflow-hidden border border-line bg-surface">
        <video ref={video} autoPlay playsInline muted aria-label={t('myPicture')} className={seen ? 'absolute inset-0 size-full -scale-x-100 object-cover' : 'hidden'} />
        {!seen && <p className="p-6 text-center text-lg text-muted">{t(listenOnly ? 'listenOnly' : camera && !stream && !trouble ? 'cameraStarting' : 'cameraOff')}</p>}
      </div>
      <div className="grid content-start gap-5">
        {listenOnly ? null : trouble ? <Notice tone="bad">{t(`trouble.${trouble}`)}</Notice> : (
          <>
            <div className="flex flex-wrap gap-3">
              <Button variant={media.mic ? 'primary' : 'secondary'} aria-pressed={media.mic} onClick={() => setMedia({ ...media, mic: !media.mic })}>{media.mic ? <Mic aria-hidden className="size-5" /> : <MicOff aria-hidden className="size-5" />}{t('mic')}</Button>
              <Button variant={camera ? 'primary' : 'secondary'} aria-pressed={camera} onClick={() => setMedia({ ...media, camera: !camera })}>{camera ? <Video aria-hidden className="size-5" /> : <VideoOff aria-hidden className="size-5" />}{t('camera')}</Button>
            </div>
            {stream && media.mic && <Level stream={stream} />}
            {mics.length > 1 && <SelectField label={t('mic')} value={micId ?? mics[0]!.deviceId} onChange={(event) => setMedia({ ...media, micId: event.target.value })}>{mics.map((item) => <option key={item.deviceId} value={item.deviceId}>{item.label}</option>)}</SelectField>}
            {camera && cameras.length > 1 && <SelectField label={t('camera')} value={cameraId ?? cameras[0]!.deviceId} onChange={(event) => setMedia({ ...media, cameraId: event.target.value })}>{cameras.map((item) => <option key={item.deviceId} value={item.deviceId}>{item.label}</option>)}</SelectField>}
          </>
        )}
        <Button variant="secondary" className="justify-self-start" onClick={beep}><Volume2 aria-hidden className="size-5" />{t('testSound')}</Button>
        {children}
        {action(chosen)}
      </div>
    </div>
  );
}
