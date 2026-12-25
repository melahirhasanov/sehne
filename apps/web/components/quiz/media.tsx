'use client';

import { type CourseFileRef, isAudio } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { type MouseEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { clock } from '@/lib/use-countdown';
import { useQuiz } from '@/lib/use-quiz';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';

const linkOf = (id: string) => api<{ url: string }>(`/course-files/${id}/link`);
/** Fayl bir dəfə yüklənir və yaddaşda qalır: imtahanda internet kəsilsə də, sualın şəkli itmir. */
export const fileQuery = (file: CourseFileRef) => ({ queryKey: ['quiz-file', file.id], queryFn: async () => { const response = await fetch((await linkOf(file.id)).url); if (!response.ok) throw new Error('file'); return response.blob(); }, staleTime: Infinity, gcTime: Infinity });

export function Sound({ file }: { file: CourseFileRef }) {
  const { q } = useQuiz();
  const query = useQuery(fileQuery(file));
  const blob = query.data;
  const attach = useCallback((node: HTMLAudioElement | null) => {
    if (!node || !blob) return;
    const url = URL.createObjectURL(blob);
    node.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <Loadable query={query}>{() => <audio ref={attach} controls aria-label={q('sound', { name: file.name })} className="w-full max-w-md" />}</Loadable>;
}

export type Point = { x: number; y: number };
export type Area = Point & { w: number; h: number };
export function Shot({ file, onPick, pin, area }: { file: CourseFileRef; onPick?: (point: Point) => void; pin?: Point | null; area?: Area }) {
  const { q } = useQuiz();
  const query = useQuery(fileQuery(file));
  const blob = query.data;
  const attach = useCallback((node: HTMLImageElement | null) => {
    if (!node || !blob) return;
    const url = URL.createObjectURL(blob);
    node.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const pick = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // Klaviatura ilə basılanda yer yoxdur: nöqtə ortaya düşür, sonra rəqəmlə dəqiqləşir.
    const at = (value: number, start: number, length: number) => (event.detail ? Math.round(Math.min(100, Math.max(0, ((value - start) / length) * 100)) * 10) / 10 : 50);
    onPick?.({ x: at(event.clientX, box.left, box.width), y: at(event.clientY, box.top, box.height) });
  };
  const marks: ReactNode = (
    <>
      {area && Object.values(area).every(Number.isFinite) && <span aria-hidden className="pointer-events-none absolute border-3 border-good bg-good/20" style={{ left: `${area.x}%`, top: `${area.y}%`, width: `${area.w}%`, height: `${area.h}%` }} />}
      {pin && <span aria-hidden className="pointer-events-none absolute size-6 -translate-1/2 border-3 border-on-accent bg-accent outline-2 outline-ink" style={{ left: `${pin.x}%`, top: `${pin.y}%` }} />}
    </>
  );
  // eslint-disable-next-line @next/next/no-img-element -- şəxsi fayl Next-in şəkil keşinə düşməməlidir
  const image = <img ref={attach} alt={file.name} className="block h-auto max-h-[70svh] max-w-full border border-line" />;
  return <Loadable query={query}>{() => (onPick ? <button type="button" aria-label={q('pickPoint')} className="relative block w-fit max-w-full cursor-crosshair" onClick={pick}>{image}{marks}</button> : <div className="relative w-fit max-w-full">{image}{marks}</div>)}</Loadable>;
}
export const Media = ({ file }: { file: CourseFileRef }) => (isAudio(file.kind) ? <Sound file={file} /> : <Shot file={file} />);

const MAX_MS = 10 * 60_000;
const upload = (blob: Blob, name: string) => {
  const body = new FormData();
  body.append('file', blob, name);
  return api<CourseFileRef>('/course-files', { method: 'POST', body });
};
/** Mikrofon yoxdursa və ya icazə verilmirsə, hazır səs faylı seçmək olur. */
export function Recorder({ file, onChange }: { file: CourseFileRef | null; onChange: (file: CourseFileRef | null) => void }) {
  const { q } = useQuiz();
  const recorder = useRef<MediaRecorder | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [length, setLength] = useState(0);
  const [unsent, setUnsent] = useState<{ blob: Blob; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach((track) => track.stop()); }, []);
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => { const ms = performance.now() - since; setLength(ms); if (ms >= MAX_MS) stop(); }, 500);
    return () => clearInterval(timer);
  }, [since]);
  const send = async (item: { blob: Blob; name: string }) => {
    setBusy(true);
    setError(null);
    setUnsent(item);
    try {
      onChange(await upload(item.blob, item.name));
      setUnsent(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((item) => MediaRecorder.isTypeSupported(item));
      const parts: Blob[] = [];
      const next = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48_000 });
      next.ondataavailable = (event) => { parts.push(event.data); };
      next.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setSince(null);
        void send({ blob: new Blob(parts, { type: next.mimeType }), name: next.mimeType.includes('mp4') ? 'cavab.m4a' : 'cavab.webm' });
      };
      recorder.current = next;
      next.start();
      setLength(0);
      setSince(performance.now());
    } catch {
      setError(q('noMic'));
    }
  };
  return (
    <div className="grid justify-items-start gap-4">
      {file && since === null && <Sound key={file.id} file={file} />}
      {since !== null ? <><p className="nums text-2xl font-bold" role="timer">{clock(length)}</p><Button onClick={stop}>{q('stopRecording')}</Button></> : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" loading={busy} onClick={() => void start()}>{q(file ? 'recordAgain' : 'record')}</Button>
          <label className="inline-flex min-h-12 items-center px-3 font-semibold underline underline-offset-4 has-focus-visible:outline-3 has-focus-visible:outline-ink">{q('chooseSound')}<input type="file" className="sr-only" accept="audio/*,.mp3,.m4a,.webm" disabled={busy} onChange={(event) => { const next = event.target.files?.[0]; event.target.value = ''; if (next) void send({ blob: next, name: next.name }); }} /></label>
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {unsent && !busy && <Button variant="secondary" onClick={() => void send(unsent)}>{q('sendAgain')}</Button>}
      <p className="text-sm text-muted">{q('recordHint')}</p>
    </div>
  );
}
