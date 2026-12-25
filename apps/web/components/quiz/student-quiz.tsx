'use client';

import type { StudentAttempt, StudentQuiz } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useLabels } from '@/lib/use-labels';
import { useQuiz } from '@/lib/use-quiz';
import { BackLink } from '../admin/form-parts';
import { LIST, LongText, ROW, StateTag } from '../courses/parts';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Exam } from './exam';
import { Review } from './review';
import { Rich } from './rich';

const SOON = 10_000;

function Start({ quiz }: { quiz: StudentQuiz }) {
  const { q } = useQuiz();
  const router = useRouter();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = quiz.mode === 'LIVE';
  const start = async () => {
    // Tam ekranı brauzer yalnız düyməyə basılan anda açır.
    if (quiz.proctor && document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => undefined);
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>(`/student/quizzes/${quiz.id}/attempts`, { method: 'POST' });
      router.push(live ? `/sagird/quiz/${quiz.id}/canli` : `/sagird/cehd/${id}`);
    } catch (reason) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      setError(messageOf(reason));
      setBusy(false);
      await queries.invalidateQueries({ queryKey: ['my-quiz', quiz.id] });
    }
  };
  if (!quiz.running && !quiz.canStart) return <Notice>{quiz.reason}</Notice>;
  return <div className="grid justify-items-start gap-4">{error && <Notice tone="bad">{error}</Notice>}<Button loading={busy} onClick={() => void start()}>{q(quiz.running ? (live ? 'backToLive' : 'continue') : live ? 'joinLive' : 'start')}</Button>{!quiz.running && !live && quiz.minutes !== null && <p className="text-muted">{q('startHint')}</p>}</div>;
}

export function StudentQuizPage({ id }: { id: string }) {
  const { q, mode, signal } = useQuiz();
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  // Açılmasını gözləyən şagird səhifəni yeniləməli olmasın.
  const query = useQuery({ queryKey: ['my-quiz', id], queryFn: () => api<StudentQuiz>(`/student/quizzes/${id}`), staleTime: 0, refetchInterval: ({ state: { data } }) => (data && !data.canStart && !data.running && !data.results.length && data.state === 'open' ? SOON : false) });
  return (
    <Loadable query={query}>
      {(quiz) => {
        const live = quiz.mode === 'LIVE';
        const facts: [string, string][] = [
          [q('modeTitle'), mode(quiz.mode)],
          [q('questions'), String(quiz.count)],
          [t('scoring'), course.points(quiz.maxPoints)],
          ...(live ? [] : ([[q('minutesShort'), quiz.minutes ? q('minuteCount', { count: quiz.minutes }) : q('noLimit')], [q('attemptsLeft'), String(quiz.left)], ...(quiz.opensAt ? [[q('opensAt'), dateTime(quiz.opensAt)]] : []), [t('dueAt'), dateTime(quiz.until)]] as [string, string][])),
        ];
        return (
          <>
            <BackLink href={`/sagird/qrup/${quiz.group.id}/tapsiriqlar`}>{t('toGroup', { name: quiz.group.name })}</BackLink>
            <PageHead title={quiz.title}><StateTag state={quiz.state} /></PageHead>
            {quiz.percent !== null && <Section title={t('grade')}><p className="display nums text-6xl">{course.score(quiz.percent, quiz.scale)}</p>{quiz.points !== null && <p className="nums mt-2 text-muted">{t('points', { points: course.points(quiz.points), max: course.points(quiz.maxPoints) })}{quiz.results.length > 1 && `. ${q('bestCounts')}`}</p>}</Section>}
            {quiz.results.length > 0 && <Section title={q('yourAttempts')}><ul className={LIST}>{quiz.results.map((attempt) => <li key={attempt.id} className="border-b border-line"><Link href={`/sagird/cehd/${attempt.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline"><span><span className="block text-lg font-semibold">{q('attemptNumber', { number: attempt.number })}</span><span className="text-muted">{dateTime(attempt.submittedAt!)}</span></span><span className="nums text-lg font-semibold">{attempt.points === null ? <span className="text-warn">{t('states.pending')}</span> : t('points', { points: course.points(attempt.points), max: course.points(quiz.maxPoints) })}</span></Link></li>)}</ul></Section>}
            <Section title={q('beforeStart')}>
              <div className="grid gap-8">
                <dl className={LIST}>{facts.map(([name, value]) => <div key={name} className={ROW}><dt className="text-muted">{name}</dt><dd className="nums text-lg font-semibold">{value}</dd></div>)}</dl>
                {quiz.text && <LongText className="text-lg">{quiz.text}</LongText>}
                {!live && <p className="max-w-[65ch]">{q('autosaveText')}</p>}
                {quiz.proctor && <div className="grid gap-2"><h3 className="text-xl">{q('tracked')}</h3><p className="max-w-[65ch]">{q('trackedText')}</p><ul className="list-disc pl-6">{(['TAB_HIDDEN', 'FULLSCREEN_EXIT', 'COPY', 'SECOND_DEVICE'] as const).map((kind) => <li key={kind}>{signal(kind)}</li>)}</ul></div>}
                <Start key={String(quiz.running)} quiz={quiz} />
              </div>
            </Section>
          </>
        );
      }}
    </Loadable>
  );
}

export function StudentAttemptPage({ id }: { id: string }) {
  const { q } = useQuiz();
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  // Hər dəqiqə yoxlanır: müəllim əlavə vaxt verərsə, sayğac özü uzanır.
  const query = useQuery({ queryKey: ['my-attempt', id], queryFn: () => api<StudentAttempt>(`/student/attempts/${id}`), staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, refetchInterval: ({ state: { data } }) => (data?.state === 'running' ? 60_000 : false) });
  return (
    <Loadable query={query}>
      {(data) => data.state === 'running' ? <Exam data={data} stamp={query.dataUpdatedAt} reload={query.refetch} /> : (
        <>
          <BackLink href={`/sagird/quiz/${data.quiz.id}`}>{data.quiz.title}</BackLink>
          <PageHead title={q('attemptDone')} text={q(data.auto ? 'autoSubmitted' : 'submitted', { date: dateTime(data.submittedAt) })} />
          <Section title={t('scores')}>{data.points === null ? <p className="text-lg">{q('waitsTeacher')}</p> : <p className="display nums text-6xl">{course.points(data.points)} / {course.points(data.quiz.maxPoints)}</p>}</Section>
          {data.answers ? <Section title={t('answers')}><Review answers={data.answers} /></Section> : (
            <Section title={t('answers')}>
              <p className="max-w-[65ch] text-muted">{q('answersHidden')}</p>
              {data.feedback.length > 0 && <ul className={`mt-6 ${LIST}`}>{data.feedback.map((item, index) => <li key={index} className="grid gap-2 border-b border-line py-4"><Rich className="font-semibold">{item.text}</Rich><LongText>{item.feedback}</LongText></li>)}</ul>}
            </Section>
          )}
        </>
      )}
    </Loadable>
  );
}
