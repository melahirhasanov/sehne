'use client';

import { type ChatMessage, chatSchema, pollInputSchema, type RoomPerson, type RoomPoll, type RoomSettings, type RoomView } from '@sehne/shared';
import { Hand, MicOff, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useDates } from '@/lib/use-dates';
import { LIST } from '../courses/parts';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Notice } from '../ui/notice';
import { canRecord, type Recorder } from './use-recorder';
import { isTeacher, userOf, type Video } from './use-video';

export type Send = (path: string, body?: object, method?: 'POST' | 'PUT') => Promise<void>;
type Shared = { view: RoomView; send: Send };

function Part({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return <section className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-4 border-b border-line p-4 last:border-b-0"><div><h3 className="text-xl">{title}</h3>{text && <p className="mt-1 text-muted">{text}</p>}</div>{children}</section>;
}
/** Düymənin öz gözləməsi və xətası: panelin qalan hissəsi işləməyə davam edir. */
export function Act({ children, run, variant = 'secondary', disabled }: { children: ReactNode; run: () => Promise<unknown>; variant?: 'primary' | 'secondary' | 'quiet'; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    await run().catch((reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return <span className="grid justify-items-start gap-2"><Button variant={variant} loading={busy} disabled={disabled} onClick={() => void go()}>{children}</Button>{error && <Notice tone="bad">{error}</Notice>}</span>;
}

// Çat

export function Chat({ id, room, messages, stale, refresh }: { id: string; room: number; messages: ChatMessage[]; stale: boolean; refresh: () => Promise<void> }) {
  const t = useTranslations('room');
  const { time } = useDates();
  const { value, set, errors, ...draft } = useDraft({ text: '' });
  const list = useRef<HTMLOListElement>(null);
  const last = messages.at(-1)?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await draft.submit(chatSchema.pick({ text: true }), async ({ text }) => { await api(`/lessons/${id}/room/chat`, { method: 'POST', body: { room, text } }); set({ text: '' }); await refresh(); });
    if (!ok) focusFirstError();
  };
  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto]">
      <ol ref={list} role="log" tabIndex={0} aria-label={t('chat')} className="grid content-start gap-4 overflow-y-auto p-4">
        {!messages.length && <li className="text-muted">{t('chatEmpty')}</li>}
        {messages.map((message) => <li key={message.id}><p className="text-sm"><b>{message.mine ? t('you') : message.author}</b>{message.teacher && !message.mine && `, ${t('teacher')}`} <span className="text-muted">{time(message.at)}</span></p><p className="break-words whitespace-pre-line">{message.text}</p></li>)}
      </ol>
      <form noValidate className="grid gap-3 border-t border-line p-4" onSubmit={(event) => void send(event)}>
        {stale && <Notice tone="bad">{t('stale')}</Notice>}
        <Field label={t('message')} autoComplete="off" maxLength={1000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
        {draft.failure && !errors.text && <Notice tone="bad">{draft.failure}</Notice>}
        <Button type="submit" loading={draft.busy}>{t('send')}</Button>
      </form>
    </div>
  );
}

// Adamlar

function Person({ person, view, send, video }: Shared & { person: RoomPerson; video: Video }) {
  const t = useTranslations('room');
  const live = video.people.find((item) => userOf(item) === person.id);
  const base = `/teacher/lessons/${view.lesson.id}/room`;
  const place = person.removed ? t('removedPerson') : person.waiting ? t('isWaiting') : !person.online ? t('offline') : person.room !== 0 ? t('room', { number: person.room }) : view.breakouts ? t('mainRoom') : t('online');
  return (
    <li className="grid gap-2 border-b border-line py-3">
      <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{person.name}</span>{person.hand && <Hand role="img" aria-label={t('handUp')} className="size-5" />}{live && !live.isMicrophoneEnabled && <MicOff role="img" aria-label={t('micOff')} className="size-4" />}<span className="text-muted">{place}</span></p>
      {view.recording && person.noConsent && person.online && <p className="text-sm text-muted">{t('noConsentNow')}</p>}
      <div className="flex flex-wrap gap-2">
        {(person.waiting || person.removed) && <Act variant="primary" run={() => send(`${base}/admit`, { studentId: person.id })}>{t(person.removed ? 'letBack' : 'admit')}</Act>}
        {person.hand && <Act run={() => send(`${base}/lower`, { studentId: person.id })}>{t('lower')}</Act>}
        {live?.isMicrophoneEnabled && <Act run={() => send(`${base}/mute`, { studentId: person.id })}>{t('mute')}</Act>}
        {(person.online || person.waiting) && !person.removed && <Confirm label={t('remove')} title={t('removeTitle', { name: person.name })} text={t('removeText')} action={() => send(`${base}/remove`, { studentId: person.id })} />}
      </div>
    </li>
  );
}
export function People({ view, send, video }: Shared & { video: Video }) {
  const t = useTranslations('room');
  if (view.role === 'student') return <ul className={`m-4 ${LIST}`}>{video.people.map((person) => <li key={person.identity} className="flex min-h-12 items-center gap-2 border-b border-line">{person.name}{person.isLocal && ` (${t('you')})`}{isTeacher(person) && <span className="text-muted">{t('teacher')}</span>}{view.hands.some((hand) => hand.id === userOf(person)) && <Hand role="img" aria-label={t('handUp')} className="size-5" />}</li>)}</ul>;
  const rank = (person: RoomPerson) => (person.waiting ? 0 : person.hand ? 1 : person.online ? 2 : 3);
  const people = view.people.toSorted((a, b) => rank(a) - rank(b) || (a.hand ?? '').localeCompare(b.hand ?? ''));
  return (
    <div className="p-4">
      <Act run={() => send(`/teacher/lessons/${view.lesson.id}/room/mute`, { studentId: null })}>{t('muteAll')}</Act>
      {people.length ? <ul className={`mt-4 ${LIST}`}>{people.map((person) => <Person key={person.id} person={person} view={view} send={send} video={video} />)}</ul> : <p className="mt-4 text-muted">{t('noStudents')}</p>}
    </div>
  );
}

// Sorğu

export function PollCard({ poll, view, send }: Shared & { poll: RoomPoll }) {
  const t = useTranslations('room');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const teacher = view.role === 'teacher';
  const vote = async (option: number) => {
    setBusy(true);
    setError(null);
    await send(`/polls/${poll.id}/vote`, { option }).catch((reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return (
    <section aria-label={t('poll')} className="mx-auto grid w-full max-w-3xl gap-4 border-b border-line p-4">
      <h2 className="font-body text-xl font-semibold tracking-normal [font-stretch:normal]">{poll.question}</h2>
      <div className="grid gap-2">
        {poll.options.map((option, index) => {
          const share = option.votes === null || !poll.total ? 0 : option.votes / poll.total;
          const row = <><span aria-hidden className="absolute inset-y-0 left-0 w-full origin-left border-r-2 border-accent bg-surface transition-transform duration-300" style={{ transform: `scaleX(${share})` }} /><span className="relative min-w-0 break-words">{option.text}{poll.mine === index && <b>{` (${t('yourVote')})`}</b>}</span>{option.votes !== null && <span className="nums relative font-semibold">{t('votes', { count: option.votes })}</span>}</>;
          const style = 'relative flex min-h-12 items-center justify-between gap-4 border border-line px-4 py-2 text-left';
          return teacher || poll.closed ? <p key={index} className={style}>{row}</p> : <button key={index} type="button" disabled={busy} aria-pressed={poll.mine === index} className={`${style} hover:border-accent aria-pressed:border-2 aria-pressed:border-accent`} onClick={() => void vote(index)}>{row}</button>;
        })}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="nums text-muted">{t(poll.closed ? 'pollClosed' : 'pollCount', { count: poll.total })}</p>{teacher && <Act run={() => send(`/teacher/polls/${poll.id}/end`)}>{t(poll.closed ? 'hidePoll' : 'closePoll')}</Act>}</div>
    </section>
  );
}
function PollForm({ view, send }: Shared) {
  const t = useTranslations('room');
  const { value, set, errors, ...draft } = useDraft({ question: '', options: ['', ''] });
  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await draft.submit(pollInputSchema, async (body) => { await send(`/teacher/lessons/${view.lesson.id}/room/polls`, body); set({ question: '', options: ['', ''] }); });
    if (!ok) focusFirstError();
  };
  return (
    <form noValidate className="grid w-full gap-4" onSubmit={(event) => void ask(event)}>
      <Field label={t('pollQuestion')} maxLength={300} value={value.question} error={errors.question} onChange={(event) => set({ question: event.target.value })} />
      {value.options.map((option, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <Field label={t('option', { number: index + 1 })} maxLength={120} value={option} error={errors[`options.${index}`]} onChange={(event) => set({ options: value.options.map((item, at) => (at === index ? event.target.value : item)) })} />
          {value.options.length > 2 && <Button variant="quiet" aria-label={t('removeOption', { number: index + 1 })} onClick={() => set({ options: value.options.filter((_, at) => at !== index) })}><X aria-hidden className="size-5" /></Button>}
        </div>
      ))}
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" loading={draft.busy}>{t('ask')}</Button>{value.options.length < 6 && <Button variant="quiet" onClick={() => set({ options: [...value.options, ''] })}><Plus aria-hidden className="size-5" />{t('addOption')}</Button>}</div>
    </form>
  );
}

// Kiçik qruplar

function Breakouts({ view, send, place, onPlace }: Shared & { place: number; onPlace: (room: number) => void }) {
  const t = useTranslations('room');
  const [count, setCount] = useState(2);
  const [rooms, setRooms] = useState<Record<string, number>>({});
  const save = (list: string[][]) => send(`/teacher/lessons/${view.lesson.id}/room/breakouts`, { rooms: list }, 'PUT');
  const here = view.people.filter((person) => person.online);
  if (view.breakouts) {
    return (
      <>
        <ul className={`w-full ${LIST}`}>
          {Array.from({ length: view.breakouts + 1 }, (_, number) => <li key={number} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3"><div className="min-w-0"><p className="font-semibold">{number ? t('room', { number }) : t('mainRoom')}</p><p className="text-muted">{view.people.filter((person) => person.online && person.room === number).map((person) => person.name).join(', ') || t('nobody')}</p></div>{place === number ? <span className="font-medium">{t('youAreHere')}</span> : <Button variant="secondary" onClick={() => onPlace(number)}>{t('goRoom')}</Button>}</li>)}
        </ul>
        <Act variant="primary" run={async () => { await save([]); onPlace(0); }}>{t('recall')}</Act>
      </>
    );
  }
  const shuffle = () => {
    const order = here.map((person) => ({ id: person.id, key: Math.random() })).sort((a, b) => a.key - b.key);
    setRooms(Object.fromEntries(order.map((person, index) => [person.id, (index % count) + 1])));
  };
  const chosen = here.filter((person) => (rooms[person.id] ?? 0) > 0 && rooms[person.id]! <= count);
  if (here.length < 2) return <p className="text-muted">{t('breakoutsNeed')}</p>;
  return (
    <>
      <SelectField label={t('roomCount')} value={count} onChange={(event) => setCount(Number(event.target.value))}>{Array.from({ length: Math.min(9, Math.max(1, here.length - 1)) }, (_, index) => index + 2).map((number) => <option key={number}>{number}</option>)}</SelectField>
      <Button variant="secondary" onClick={shuffle}>{t('shuffle')}</Button>
      <div className="grid w-full gap-3">{here.map((person) => <SelectField key={person.id} label={person.name} value={(rooms[person.id] ?? 0) <= count ? (rooms[person.id] ?? 0) : 0} onChange={(event) => setRooms({ ...rooms, [person.id]: Number(event.target.value) })}><option value={0}>{t('mainRoom')}</option>{Array.from({ length: count }, (_, index) => <option key={index} value={index + 1}>{t('room', { number: index + 1 })}</option>)}</SelectField>)}</div>
      <Act variant="primary" disabled={!chosen.length} run={() => save(Array.from({ length: count }, (_, index) => chosen.filter((person) => rooms[person.id] === index + 1).map((person) => person.id)))}>{t('startBreakouts')}</Act>
    </>
  );
}

// Müəllimin alətləri

function QuizTool({ view, send }: Shared) {
  const t = useTranslations('room');
  const [picked, setPicked] = useState('');
  const base = `/teacher/lessons/${view.lesson.id}/room/quiz`;
  if (view.quiz) return <><p className="font-semibold">{view.quiz.name}</p><Act run={() => send(base, { quizId: null }, 'PUT')}>{t('hideQuiz')}</Act></>;
  const quizId = view.quizzes.some((quiz) => quiz.id === picked) ? picked : (view.quizzes[0]?.id ?? '');
  const start = async () => {
    const { state } = await api<{ state: string }>(`/teacher/quizzes/${quizId}/live`);
    if (state === 'IDLE') await api(`/teacher/quizzes/${quizId}/live`, { method: 'POST', body: { action: 'open', seen: null } });
    await send(base, { quizId }, 'PUT');
  };
  return (
    <>
      {view.quizzes.length ? <><SelectField label={t('quiz')} value={quizId} onChange={(event) => setPicked(event.target.value)}>{view.quizzes.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.name}</option>)}</SelectField><Act variant="primary" run={start}>{t('startQuiz')}</Act></> : <p className="text-muted">{t('noQuiz')}</p>}
      <Button asChild variant="quiet"><Link href={`/muellim/qrup/${view.lesson.group.id}/tapsiriqlar`} target="_blank">{t('groupQuizzes')}</Link></Button>
    </>
  );
}
function RecordTool({ view, recorder }: { view: RoomView; recorder: Recorder }) {
  const t = useTranslations('room');
  const silent = view.people.filter((person) => person.noConsent);
  if (!canRecord()) return <p className="text-muted">{t('recordUnsupported')}</p>;
  return (
    <>
      {silent.length > 0 && <Notice>{t('noConsent', { names: silent.map((person) => person.name).join(', ') })}</Notice>}
      {recorder.active ? <Button loading={recorder.busy} onClick={() => void recorder.stop()}>{t('stopRecording')}</Button> : view.recording ? <p className="text-muted">{t('recordedElsewhere')}</p> : <Button variant="secondary" loading={recorder.busy} onClick={() => void recorder.start()}>{t('startRecording')}</Button>}
      {recorder.error && <Notice tone="bad">{recorder.error}</Notice>}
    </>
  );
}
export function Tools({ view, send, place, onPlace, recorder }: Shared & { place: number; onPlace: (room: number) => void; recorder: Recorder }) {
  const t = useTranslations('room');
  const [error, setError] = useState<string | null>(null);
  const save = (change: Partial<RoomSettings>) => { setError(null); void send(`/teacher/lessons/${view.lesson.id}/room/settings`, { ...view.settings, ...change }, 'PUT').catch((reason: unknown) => setError(messageOf(reason))); };
  const toggle = (key: keyof RoomSettings) => <Check key={key} checked={view.settings[key]} onChange={(event) => save({ [key]: event.target.checked })}>{t(`settings.${key}`)}</Check>;
  return (
    <>
      <Part title={t('roomRules')}><div>{(['waiting', 'locked', 'studentShare', 'studentDraw', 'board'] as const).map(toggle)}</div>{error && <Notice tone="bad">{error}</Notice>}</Part>
      <Part title={t('quiz')} text={t('quizText')}><QuizTool view={view} send={send} /></Part>
      <Part title={t('poll')} text={t('pollText')}><PollForm view={view} send={send} /></Part>
      <Part title={t('breakouts')}><Breakouts view={view} send={send} place={place} onPlace={onPlace} /></Part>
      <Part title={t('recording')} text={t('recordingText')}><RecordTool view={view} recorder={recorder} /></Part>
    </>
  );
}
