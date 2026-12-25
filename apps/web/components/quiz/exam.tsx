'use client';

import type { AnswerValue, CourseFileRef, ProctorKind, RunningAttempt } from '@sehne/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CloudOff, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from '@/lib/api';
import { cn } from '@/lib/cn';
import { hasFormula } from '@/lib/formula';
import { messageOf } from '@/lib/form';
import type { SaveState } from '@/lib/outbox';
import { useAnswers } from '@/lib/use-answers';
import { clock, useCountdown } from '@/lib/use-countdown';
import { useCourse } from '@/lib/use-course';
import { useQuiz } from '@/lib/use-quiz';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Notice } from '../ui/notice';
import { fileQuery } from './media';
import { AnswerField, isAnswered, QuestionText } from './question';
import { loadFormula } from './rich';

export function SaveNote({ state, idle, empty = false }: { state: SaveState; idle: string; /** Hələ saxlanan heç nə yoxdur: ✓ göstərilmir. */ empty?: boolean }) {
  const { q } = useQuiz();
  const Icon = state === 'saved' ? Check : state === 'saving' ? LoaderCircle : CloudOff;
  const blank = empty && state === 'saved';
  return <p role="status" className={cn('flex items-center gap-2', state === 'offline' ? 'font-semibold text-warn' : 'text-muted')}>{!blank && <Icon aria-hidden className={cn('size-5 shrink-0', state === 'saving' && 'animate-spin')} />}{state === 'saved' ? idle : q(`save_state.${state}`)}</p>;
}

/** Yalnız müəllimə siqnal: heç nə bloklanmır, bal dəyişmir. Şagird bunu başlamazdan əvvəl oxuyur. */
function useProctor(id: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const report = (kind: ProctorKind) => void api(`/student/attempts/${id}/events`, { method: 'POST', body: { kind } }).catch(() => undefined);
    const hidden = () => { if (document.hidden) report('TAB_HIDDEN'); };
    const screen = () => { if (!document.fullscreenElement) report('FULLSCREEN_EXIT'); };
    const copy = () => report('COPY');
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('fullscreenchange', screen);
    document.addEventListener('copy', copy);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('fullscreenchange', screen);
      document.removeEventListener('copy', copy);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [id, on]);
}
function FullscreenButton() {
  const { q } = useQuiz();
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement) || !document.fullscreenEnabled);
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  return !full && <Button variant="secondary" onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}>{q('fullscreen')}</Button>;
}

export function Exam({ data, stamp, reload }: { data: RunningAttempt; stamp: number; reload: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const course = useCourse();
  const queries = useQueryClient();
  const { questions, quiz } = data;
  const [index, setIndex] = useState(0);
  const [files, setFiles] = useState<Record<string, CourseFileRef>>(data.files);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const { answers, answer, state, box } = useAnswers(data.id, data.answers, (reason) => { if (reason instanceof ApiFailure && reason.code === 'ATTEMPT_OVER') void reload(); else setError(messageOf(reason)); });
  useProctor(data.id, quiz.proctor);

  // Sonrakı sualların şəkli və formulası indidən yüklənir: internet kəsilsə də, imtahan davam edir.
  useEffect(() => {
    for (const { file } of questions) if (file) void queries.prefetchQuery(fileQuery(file));
    if (questions.some((item) => hasFormula([item.text, ...item.parts, ...item.options.map((option) => option.text), ...item.left.map((entry) => entry.text)].join('\n')))) void loadFormula().catch(() => undefined);
  }, [questions, queries]);

  const submit = async () => {
    // Cavab hələ yoldadırsa, əvvəl o çatmalıdır.
    if (!(await box.flush()) && Object.keys(box.unsent()).length) throw new ApiFailure(0, 'NETWORK', q('submitOffline'));
    await api(`/student/attempts/${data.id}/submit`, { method: 'POST' });
    box.clear();
    await Promise.all([reload(), ...[['my-works'], ['student'], ['my-quiz'], ['my-grades']].map((queryKey) => queries.invalidateQueries({ queryKey }))]);
  };
  const left = useCountdown(data.remaining, stamp, () => {
    setEnding(true);
    // Göndərmək alınmasa da, server işi özü təhvil verir.
    void submit().catch(() => new Promise((resolve) => { setTimeout(resolve, 6000); }).then(reload));
  });
  const minutes = left === null || !left ? null : left <= 60_000 ? 1 : left <= 300_000 ? 5 : null;

  const go = (next: number) => { moved.current = true; setIndex(next); };
  useEffect(() => {
    if (!moved.current) return;
    area.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    area.current?.scrollIntoView({ block: 'start' });
  }, [index]);

  const question = questions[index]!;
  const done = questions.filter((item) => isAnswered(answers[item.id])).length;
  const empty = questions.length - done;
  const change = (value: AnswerValue, file?: CourseFileRef | null) => {
    setError(null);
    if (file) setFiles((current) => ({ ...current, [question.id]: file }));
    answer(question.id, value);
  };
  if (ending) return <div className="grid min-h-60 place-content-center gap-3 text-center"><h1 className="text-4xl">{q('timeOver')}</h1><p role="status" className="text-lg">{q('timeOverText')}</p></div>;
  return (
    <>
      <div className="sticky top-0 z-20 -mx-5 mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line bg-bg px-5 py-3 sm:-mx-10 sm:px-10">
        <div className="min-w-0"><h1 className="font-body truncate text-lg tracking-normal [font-stretch:normal]">{quiz.title}</h1><SaveNote state={state} idle={q('allSaved')} /></div>
        {left !== null && <p role="timer" className={cn('display nums text-4xl', minutes !== null && 'text-bad')}><span className="sr-only">{q('timeLeft')} </span>{clock(left)}</p>}
      </div>
      <p role="status" className="sr-only">{minutes !== null && q('minutesLeft', { count: minutes })}</p>
      {state === 'offline' && <Notice className="mb-6">{q('offlineText')}</Notice>}
      {error && <Notice tone="bad" className="mb-6">{error}</Notice>}
      {quiz.proctor && <div className="mb-6"><FullscreenButton /></div>}
      <div ref={area} key={question.id} className="grid scroll-mt-28 grid-cols-[minmax(0,1fr)] gap-6">
        <p className="nums text-muted">{q('questionOf', { number: index + 1, total: questions.length })}. {course.t('pointCount', { points: course.points(question.points) })}</p>
        <QuestionText heading="h2" id="exam-question" question={question} />
        <AnswerField question={question} value={answers[question.id] ?? null} file={files[question.id] ?? null} labelledBy="exam-question" onChange={change} />
      </div>
      <div className="mt-10 flex flex-wrap gap-3">
        <Button variant="secondary" disabled={!index} onClick={() => go(index - 1)}>{q('previous')}</Button>
        <Button variant={index === questions.length - 1 ? 'secondary' : 'primary'} disabled={index === questions.length - 1} onClick={() => go(index + 1)}>{q('next')}</Button>
      </div>
      <nav aria-label={q('allQuestions')} className="mt-10 border-t border-line pt-6">
        <p className="mb-4 text-lg font-semibold">{q('doneCount', { done, total: questions.length })}</p>
        <ol className="flex flex-wrap gap-2">
          {questions.map((item, position) => {
            const filled = isAnswered(answers[item.id]);
            return <li key={item.id}><button type="button" aria-current={position === index ? 'step' : undefined} aria-label={q(filled ? 'numberDone' : 'numberEmpty', { number: position + 1 })} className={cn('nums relative grid size-12 place-items-center border font-semibold aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 aria-[current=step]:outline-ink', filled ? 'border-accent bg-accent text-on-accent' : 'border-line hover:bg-surface')} onClick={() => go(position)}>{position + 1}</button></li>;
          })}
        </ol>
      </nav>
      <div className="mt-10"><Confirm label={q('submit')} title={q('submitTitle')} text={empty ? q('submitEmpty', { count: empty }) : q('submitFull')} action={submit} /></div>
    </>
  );
}
