'use client';

import type { LiveAction, LiveCell, LiveGoal, StudentLive, TeacherLive } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, Circle, Clock, Minus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { messageOf } from '@/lib/form';
import { useAnswers } from '@/lib/use-answers';
import { useCourse } from '@/lib/use-course';
import { clock, useCountdown } from '@/lib/use-countdown';
import { useLive } from '@/lib/use-live';
import { useQuiz } from '@/lib/use-quiz';
import { BackLink } from '../admin/form-parts';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { SaveNote } from './exam';
import { AnswerField, isAnswered, QuestionText, Solution } from './question';
import { useTeacherQuiz } from './quiz-form';
import { Rich } from './rich';

/** Ortaq məqsəd: komandalar bir-biri ilə yarışmır, hər düzgün cavab eyni xətti uzadır. */
function Goal({ goal }: { goal: Omit<LiveGoal, 'teams'> }) {
  const { q } = useQuiz();
  const percent = Math.min(100, Math.round((goal.reached / goal.target) * 100));
  return <div className="grid gap-2"><p className="flex justify-between gap-4 text-lg font-semibold"><span>{q(goal.reached >= goal.target ? 'goalDone' : 'goalTitle')}</span><span className="nums">{goal.reached} / {goal.target}</span></p><div role="progressbar" aria-label={q('goalTitle')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-4 border border-line"><div className="h-full origin-left bg-accent transition-transform duration-500" style={{ transform: `scaleX(${percent / 100})` }} /></div></div>;
}
function Timer({ remaining, stamp, onEnd }: { remaining: number | null; stamp: unknown; onEnd: () => void }) {
  const left = useCountdown(remaining, stamp, onEnd);
  return left !== null && <p role="timer" className="display nums text-5xl">{clock(left)}</p>;
}

const CELL: Record<LiveCell, { icon: typeof Check; style: string }> = { right: { icon: Check, style: 'text-good' }, part: { icon: Circle, style: 'text-warn' }, wrong: { icon: X, style: 'text-bad' }, check: { icon: Clock, style: 'text-warn' }, none: { icon: Minus, style: 'text-muted' } };
function Grid({ data }: { data: TeacherLive }) {
  const { q } = useQuiz();
  const { t } = useCourse();
  const shown = (data.index ?? -1) + 1;
  return (
    <div className="grid gap-4">
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={q('grid')}>
        <table className="text-left">
          <thead><tr className="border-b-2 border-line"><th scope="col" className="sticky left-0 z-10 min-w-40 bg-bg py-3 pr-4 font-semibold">{t('student')}</th>{data.questions.slice(0, shown).map((question, index) => <th key={question.id} scope="col" title={question.text} className="nums min-w-12 px-2 text-center font-semibold">{index + 1}</th>)}</tr></thead>
          <tbody>{data.students.filter((student) => student.joined).map((student) => <tr key={student.id} className="border-b border-line"><th scope="row" className="sticky left-0 z-10 bg-bg py-3 pr-4 font-semibold">{student.name}{student.team !== null && <span className="block font-normal text-muted">{q('team', { number: student.team })}</span>}</th>{student.cells.slice(0, shown).map((cell, index) => { const { icon: Icon, style } = CELL[cell]; return <td key={index} className="px-2 text-center"><Icon role="img" aria-label={q(`cells.${cell}`)} className={cn('mx-auto size-5', style)} /></td>; })}</tr>)}</tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">{(Object.keys(CELL) as LiveCell[]).map((cell) => { const { icon: Icon, style } = CELL[cell]; return <li key={cell} className="inline-flex items-center gap-1.5"><Icon aria-hidden className={cn('size-4', style)} />{q(`cells.${cell}`)}</li>; })}</ul>
    </div>
  );
}

function Board({ id, title, initial, embedded }: { id: string; title: string; initial: TeacherLive; embedded?: boolean }) {
  const { q } = useQuiz();
  const { data, stale, refresh } = useLive<TeacherLive>(`quiz:${id}:board`, () => api(`/teacher/quizzes/${id}/live`), initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (action: LiveAction) => { await api(`/teacher/quizzes/${id}/live`, { method: 'POST', body: { action, seen: data.index } }); await refresh(); };
  const act = async (action: LiveAction) => {
    setBusy(true);
    setError(null);
    await send(action).catch(async (reason: unknown) => { setError(messageOf(reason)); await refresh(); });
    setBusy(false);
  };
  const joined = data.students.filter((student) => student.joined);
  const answered = data.index === null ? 0 : joined.filter((student) => student.cells[data.index!] !== 'none').length;
  const { question, state } = data;
  const last = data.index === data.total - 1;
  const { answer } = question?.question ?? {};
  const choices = !answer ? [] : answer.type === 'SINGLE' || answer.type === 'MULTI' ? answer.options : answer.type === 'TRUE_FALSE' ? [{ id: 'true', text: q('true') }, { id: 'false', text: q('false') }] : [];
  const closed = state === 'CLOSED';
  const right = (choice: string) => (answer?.type === 'MULTI' ? answer.correct.includes(choice) : answer?.type === 'SINGLE' || answer?.type === 'TRUE_FALSE' ? String(answer.correct) === choice : false);
  return (
    <>
      {embedded ? <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-3xl">{title}</h2>{data.index !== null && <p className="mt-1 text-muted">{q('questionOf', { number: data.index + 1, total: data.total })}</p>}</div><Timer remaining={data.remaining} stamp={data} onEnd={() => void refresh()} /></div> : <PageHead title={title} text={data.index === null ? undefined : q('questionOf', { number: data.index + 1, total: data.total })}><Timer remaining={data.remaining} stamp={data} onEnd={() => void refresh()} /></PageHead>}
      {stale && <Notice tone="bad" className="mb-6">{q('stale')}</Notice>}
      {state === 'IDLE' && <div className="grid justify-items-start gap-5"><p className="max-w-[60ch] text-lg">{q('idleText')}</p><Button loading={busy} onClick={() => void act('open')}>{q('openRoom')}</Button></div>}
      {state === 'LOBBY' && <div className="grid justify-items-start gap-6"><p className="text-2xl font-semibold" role="status">{q('joinedCount', { count: joined.length, total: data.students.length })}</p><ul className="flex flex-wrap gap-2">{data.students.map((student) => <li key={student.id} className={cn('border px-4 py-2', student.joined ? 'border-accent bg-accent font-semibold text-on-accent' : 'border-dashed border-line text-muted')}>{student.name}</li>)}</ul><div className="flex flex-wrap gap-3"><Button loading={busy} disabled={!joined.length} onClick={() => void act('next')}>{q('startLive')}</Button><Button variant="secondary" disabled={busy} onClick={() => void act('end')}>{q('closeRoom')}</Button></div></div>}
      {question && state !== 'ENDED' && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <QuestionText question={{ text: question.question.text, file: question.file, type: question.question.answer.type }} />
          {choices.length > 0 && <ul className="grid max-w-2xl gap-2">{choices.map((choice) => { const count = data.choices.find((item) => item.id === choice.id)?.count ?? 0; const good = closed && right(choice.id); return <li key={choice.id} className={cn('flex min-h-13 items-center justify-between gap-4 border px-4 py-2 text-lg', good ? 'border-good font-bold text-good' : 'border-line')}><span className="inline-flex items-center gap-2">{good && <Check role="img" aria-label={q('rightAnswer')} className="size-5 shrink-0" />}<Rich>{choice.text}</Rich></span>{closed && <span className="nums shrink-0">{q('chose', { count })}</span>}</li>; })}</ul>}
          {closed && !choices.length && <div className="text-lg"><p className="mb-1 text-base text-muted">{q('rightAnswer')}</p><Solution answer={question.question.answer} file={question.file} /></div>}
          {closed && question.question.explanation && <p className="max-w-[65ch] text-lg"><Rich>{question.question.explanation}</Rich></p>}
          <p role="status" className="nums text-xl font-semibold">{q('answeredCount', { count: answered, total: joined.length })}</p>
          <div className="flex flex-wrap gap-3">
            {state === 'QUESTION' ? <Button loading={busy} onClick={() => void act('close')}>{q('closeQuestion')}</Button> : !last && <Button loading={busy} onClick={() => void act('next')}>{q('nextQuestion')}</Button>}
            {closed && last ? <Button loading={busy} onClick={() => void act('end')}>{q('endLive')}</Button> : <Confirm label={q('endLive')} title={q('endTitle')} text={q('endText')} action={() => send('end')} />}
          </div>
        </div>
      )}
      {state === 'ENDED' && <div className="grid justify-items-start gap-5"><p className="text-lg">{q('endedText')}</p><div className="flex flex-wrap gap-3"><Button asChild><Link href={`/muellim/quiz/${id}`} target={embedded ? '_blank' : undefined}>{q('results')}</Link></Button><Button asChild variant="secondary"><Link href={`/muellim/quiz/${id}/analiz`} target={embedded ? '_blank' : undefined}>{q('analysis')}</Link></Button></div></div>}
      {data.goal && <div className="mt-10 grid gap-4 border-t border-line pt-8"><Goal goal={data.goal} /><ul className="grid gap-3 sm:grid-cols-2">{data.goal.teams.map((team) => <li key={team.name}><b>{q('team', { number: team.name })}</b><span className="block text-muted">{team.members.join(', ')}</span></li>)}</ul></div>}
      {data.index !== null && <div className="mt-10 border-t border-line pt-8"><h2 className="mb-5 text-2xl">{q('grid')}</h2><Grid data={data} /></div>}
      {error && <Notice tone="bad" className="mt-6">{error}</Notice>}
    </>
  );
}
/** embedded: dərs otağının içində açılıb, səhifə başlığı və keçidlər orada artıqdır. */
export function LiveBoard({ id, embedded }: { id: string; embedded?: boolean }) {
  const { q } = useQuiz();
  const quiz = useTeacherQuiz(id);
  const query = useQuery({ queryKey: ['live-board', id], queryFn: () => api<TeacherLive>(`/teacher/quizzes/${id}/live`), refetchOnWindowFocus: false, gcTime: 0 });
  return <>{!embedded && <BackLink href={`/muellim/quiz/${id}`}>{quiz.data?.title ?? q('backToQuiz')}</BackLink>}<Loadable query={query}>{(data) => <Board embedded={embedded} id={id} title={quiz.data?.title ?? q('liveTitle')} initial={data} />}</Loadable></>;
}

function Play({ id, initial, embedded }: { id: string; initial: StudentLive; embedded?: boolean }) {
  const { q } = useQuiz();
  const router = useRouter();
  const { data, stale, refresh } = useLive<StudentLive>(`quiz:${id}`, () => api(`/student/quizzes/${id}/live`), initial, 400);
  const [error, setError] = useState<string | null>(null);
  const { answers, answer, state: saving } = useAnswers(data.attempt, {}, (reason) => { setError(messageOf(reason)); void refresh(); });
  const { question, state, goal, team } = data;
  const heading = useRef<HTMLDivElement>(null);
  const current = question?.id;
  useEffect(() => { if (state === 'ENDED' && !embedded) router.replace(`/sagird/cehd/${data.attempt}`); }, [state, data.attempt, router, embedded]);
  useEffect(() => { if (current) heading.current?.querySelector<HTMLElement>('h2, h3')?.focus(); }, [current]);
  const Title = embedded ? 'h2' : 'h1';
  const value = question ? (question.id in answers ? answers[question.id]! : data.value) : null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <div className="flex flex-wrap items-end justify-between gap-5"><Title className="nums font-body text-xl font-semibold tracking-normal [font-stretch:normal]">{data.index === null || state === 'ENDED' ? q('liveTitle') : q('questionOf', { number: data.index + 1, total: data.total })}</Title>{state === 'QUESTION' && <Timer remaining={data.remaining} stamp={data} onEnd={() => void refresh()} />}</div>
      {stale && <Notice tone="bad">{q('stale')}</Notice>}
      {error && !question && <Notice>{error}</Notice>}
      {embedded && state === 'ENDED' && <div className="grid justify-items-start gap-4"><p role="status" className="text-2xl font-semibold">{q('endedStudent')}</p><Button asChild variant="secondary"><Link href={`/sagird/cehd/${data.attempt}`} target="_blank">{q('myResult')}</Link></Button></div>}
      {question && state !== 'ENDED' ? (
        <div ref={heading} key={question.id} className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <QuestionText heading={embedded ? 'h3' : 'h2'} id="live-question" question={question} />
          <AnswerField question={question} value={value} file={null} labelledBy="live-question" onChange={(next) => { setError(null); answer(question.id, next); }} />
          <SaveNote state={saving} empty={!isAnswered(value)} idle={isAnswered(value) ? q('sent') : q('notAnswered')} />
        </div>
      ) : state !== 'ENDED' && <p role="status" className="text-2xl font-semibold">{q(state === 'LOBBY' ? 'lobbyText' : 'waitNext')}</p>}
      {team && <div><p className="text-lg font-semibold">{q('yourTeam', { number: team.name })}</p><p className="text-muted">{team.members.join(', ')}</p></div>}
      {goal && <Goal goal={goal} />}
    </div>
  );
}
export function LivePlay({ id, embedded }: { id: string; embedded?: boolean }) {
  const { q } = useQuiz();
  const query = useQuery({ queryKey: ['live-play', id], queryFn: () => api<StudentLive>(`/student/quizzes/${id}/live`), refetchOnWindowFocus: false, gcTime: 0 });
  return <>{!embedded && <BackLink href={`/sagird/quiz/${id}`}>{q('backToQuiz')}</BackLink>}<Loadable query={query}>{(data) => <Play embedded={embedded} id={id} initial={data} />}</Loadable></>;
}
