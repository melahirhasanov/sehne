'use client';

import { COURSE_FILE_ACCEPT, COURSE_FILE_MAX_BYTES, type CourseFileRef, type FileNote, type MarkedFile, MAX_FILES } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { FileText, ImageIcon, LoaderCircle, Trash2, Volume2 } from 'lucide-react';
import { type MouseEvent, useId, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { LIST } from './parts';

const linkOf = (id: string) => api<{ url: string }>(`/course-files/${id}/link`);
const Icon = ({ kind }: { kind: CourseFileRef['kind'] }) => {
  const Shape = kind === 'image' ? ImageIcon : kind === 'audio' ? Volume2 : FileText;
  return <Shape aria-hidden className="size-5 shrink-0" />;
};

function Pins({ notes }: { notes: FileNote[] }) {
  return notes.map((note, index) => note.x !== null && note.y !== null && <span key={index} aria-hidden className="nums pointer-events-none absolute grid size-7 -translate-1/2 place-items-center border-2 border-on-accent bg-accent text-sm font-bold text-on-accent" style={{ left: `${note.x}%`, top: `${note.y}%` }}>{index + 1}</span>);
}

/** Link 5 dəqiqə işləyir, ona görə şəkil hər açılışda yenisini alır. */
function Photo({ file, notes = [], onPick }: { file: CourseFileRef; notes?: FileNote[]; onPick?: (x: number, y: number) => void }) {
  const { t } = useCourse();
  const link = useQuery({ queryKey: ['course-file', file.id], queryFn: () => linkOf(file.id), staleTime: 240_000, gcTime: 0, refetchOnWindowFocus: false });
  const pick = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // Klaviatura ilə basılanda yer yoxdur: qeyd ortaya düşür, sonra rəqəmlə dəqiqləşir.
    const at = (value: number, start: number, length: number) => (event.detail ? Math.round(Math.min(100, Math.max(0, ((value - start) / length) * 100))) : 50);
    onPick?.(at(event.clientX, box.left, box.width), at(event.clientY, box.top, box.height));
  };
  return (
    <Loadable query={link}>
      {({ url }) => {
        // eslint-disable-next-line @next/next/no-img-element -- şəxsi fayl Next-in şəkil keşinə düşməməlidir
        const image = <img src={url} alt={file.name} className="block h-auto max-w-full border border-line" />;
        return (
          <div className="grid justify-items-start gap-2">
            {onPick ? <button type="button" aria-label={t('pinHere', { name: file.name })} className="relative block cursor-crosshair" onClick={pick}>{image}<Pins notes={notes} /></button> : <div className="relative">{image}<Pins notes={notes} /></div>}
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">{t('openFull')}</a>
          </div>
        );
      }}
    </Loadable>
  );
}

function FileButton({ file }: { file: CourseFileRef }) {
  const course = useCourse();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (file.kind === 'image') return setOpen(!open);
    setBusy(true);
    setError(null);
    try {
      window.location.assign((await linkOf(file.id)).url);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid min-w-0 gap-3">
      <button type="button" aria-expanded={file.kind === 'image' ? open : undefined} disabled={busy} className="inline-flex min-h-12 max-w-full items-center gap-3 text-left font-medium hover:underline" onClick={() => void run()}>
        {busy ? <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin" /> : <Icon kind={file.kind} />}<span className="min-w-0 break-words">{file.name}</span><span className="nums shrink-0 font-normal text-muted">{course.size(file.size)}</span>
      </button>
      {error && <Notice tone="bad">{error}</Notice>}
      {open && <Photo file={file} />}
    </div>
  );
}
export function Files({ files }: { files: CourseFileRef[] }) {
  return files.length > 0 && <ul className={LIST}>{files.map((file) => <li key={file.id} className="border-b border-line"><FileButton file={file} /></li>)}</ul>;
}

/** single: sualın bir şəkli və ya səsi. */
export function FilePicker({ files, onChange, error: outer, single }: { single?: boolean; files: CourseFileRef[]; onChange: (change: (files: CourseFileRef[]) => CourseFileRef[]) => void; error?: string }) {
  const course = useCourse();
  const { t } = course;
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (list: File[]) => {
    setError(null);
    if (!single && files.length + list.length > MAX_FILES) return setError(t('tooMany', { count: MAX_FILES }));
    const big = list.find((file) => file.size > COURSE_FILE_MAX_BYTES);
    if (big) return setError(t('tooBig', { name: big.name }));
    setBusy(true);
    for (const file of list) {
      try {
        const body = new FormData();
        body.append('file', file);
        const added = await api<CourseFileRef>('/course-files', { method: 'POST', body });
        onChange((current) => [...current, added]);
      } catch (reason) {
        setError(`${file.name}: ${messageOf(reason)}`);
        break;
      }
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-3">
      <p id={`${id}-label`} className="font-medium">{t(single ? 'questionFile' : 'files')}</p>
      {files.length > 0 && (
        <ul className={LIST}>
          {files.map((file) => (
            <li key={file.id} className="flex min-h-12 items-center gap-3 border-b border-line">
              <Icon kind={file.kind} /><span className="min-w-0 flex-1 break-words">{file.name}</span><span className="nums text-muted">{course.size(file.size)}</span>
              <button type="button" className="inline-grid size-11 place-items-center hover:bg-surface" aria-label={t('removeFile', { name: file.name })} onClick={() => onChange((current) => current.filter((item) => item.id !== file.id))}><Trash2 aria-hidden className="size-5" /></button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={id} className="inline-flex min-h-12 items-center gap-2 justify-self-start border border-current px-6 font-semibold hover:bg-surface has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
        {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}{busy ? t('uploading') : t('addFile')}
        <input id={id} type="file" multiple={!single} className="sr-only" accept={single ? 'image/jpeg,image/png,image/webp,.mp3,.m4a,.webm' : COURSE_FILE_ACCEPT} disabled={busy} aria-describedby={`${id}-hint`} onChange={(event) => { const list = [...(event.target.files ?? [])]; event.target.value = ''; if (list.length) void upload(list); }} />
      </label>
      <p id={`${id}-hint`} className="text-sm text-muted">{t(single ? 'questionFileHint' : 'fileHint')}</p>
      {(error ?? outer) && <Notice tone="bad">{error ?? outer}</Notice>}
    </div>
  );
}

/** Şagirdin faylı və müəllimin üstündəki qeydləri. */
export function MarkedFiles({ files }: { files: MarkedFile[] }) {
  const { t } = useCourse();
  return (
    <div className="grid gap-6">
      {files.map((file) => !file.notes.length ? <Files key={file.id} files={[file]} /> : (
        <div key={file.id} className="grid gap-3 border-t border-line pt-3">
          {file.kind === 'image' ? <><p className="font-medium break-words">{file.name}</p><Photo file={file} notes={file.notes} /></> : <FileButton file={file} />}
          <ol className="grid list-decimal gap-1 pl-6">{file.notes.map((note, index) => <li key={index} className="break-words">{note.page !== null && <span className="text-muted">{t('onPage', { page: note.page })} </span>}{note.text}</li>)}</ol>
        </div>
      ))}
    </div>
  );
}

export function NotesEditor({ file, readOnly }: { file: MarkedFile; readOnly: boolean }) {
  const { t } = useCourse();
  const [saved, setSaved] = useState(file.notes);
  const [notes, setNotes] = useState(file.notes);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  if (readOnly) return <MarkedFiles files={[file]} />;
  const image = file.kind === 'image';
  const add = (x: number | null, y: number | null) => { setMessage(null); setNotes((list) => [...list, { text: '', x, y, page: null }]); };
  const set = (index: number, change: Partial<FileNote>) => { setMessage(null); setNotes((list) => list.map((note, position) => (position === index ? { ...note, ...change } : note))); };
  const save = async () => {
    if (notes.some((note) => !note.text.trim() || Number.isNaN(note.x) || Number.isNaN(note.y) || Number.isNaN(note.page))) return setMessage({ tone: 'bad', text: t('noteEmpty') });
    setBusy(true);
    try {
      await api(`/teacher/course-files/${file.id}/notes`, { method: 'PUT', body: { notes } });
      setSaved(notes);
      setMessage({ tone: 'good', text: t('notesSaved') });
    } catch (reason) {
      setMessage({ tone: 'bad', text: messageOf(reason) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 border-t border-line pt-4">
      {image ? <><p className="font-medium break-words">{file.name}</p><p className="text-muted">{t('pinHint')}</p><Photo file={file} notes={notes} onPick={add} /></> : <FileButton file={file} />}
      {notes.length > 0 && (
        <ol className="grid gap-4">
          {notes.map((note, index) => (
            <li key={index} className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto]">
              <Field label={t('note', { number: index + 1 })} maxLength={500} autoFocus={!note.text} value={note.text} onChange={(event) => set(index, { text: event.target.value })} />
              {image ? <div className="flex gap-3"><NumberField className="w-24" label={t('fromLeft')} value={note.x} onChange={(x) => set(index, { x: x === null ? 0 : Math.min(100, Math.max(0, x)) })} /><NumberField className="w-24" label={t('fromTop')} value={note.y} onChange={(y) => set(index, { y: y === null ? 0 : Math.min(100, Math.max(0, y)) })} /></div> : <NumberField className="w-28" label={t('page')} value={note.page} onChange={(page) => set(index, { page })} />}
              <button type="button" className="inline-grid size-12 place-items-center hover:bg-surface" aria-label={t('removeNote', { number: index + 1 })} onClick={() => { setMessage(null); setNotes((list) => list.filter((_, position) => position !== index)); }}><Trash2 aria-hidden className="size-5" /></button>
            </li>
          ))}
        </ol>
      )}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="flex flex-wrap gap-3">
        {!image && <Button variant="secondary" onClick={() => add(null, null)}>{t('addNote')}</Button>}
        {JSON.stringify(notes) !== JSON.stringify(saved) && <Button variant="secondary" loading={busy} onClick={() => void save()}>{t('saveNotes')}</Button>}
      </div>
    </div>
  );
}
