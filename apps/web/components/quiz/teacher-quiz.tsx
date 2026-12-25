'use client';

import { attemptGradesSchema, type AttemptRow, PROCTOR_KINDS, type QuizAnalysis, quizStudentSchema, type QuizStudentRow, type TeacherAttempt, type TeacherQuiz } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { useQuiz } from '@/lib/use-quiz';
import { BackLink, SaveBar } from '../admin/form-parts';
import { LIST, LongText, StateTag } from '../courses/parts';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm, Modal } from '../ui/confirm';
import { Field, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { Empty, Table } from '../ui/table';
import { QuestionLine } from './bank';
import { Solution } from './question';
import { useTeacherQuiz } from './quiz-form';
import { Review } from './review';
import { Rich } from './rich';

function StudentForm({ quiz, row, onSaved }: { quiz: TeacherQuiz; row: QuizStudentRow; onSaved: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const { t } = useCourse();
  const { value, set, errors, ...draft } = useDraft(row.extra);
  const live = quiz.mode === 'LIVE';
  const save = () => void draft.submit(quizStudentSchema, async (body) => { await api(`/teacher/quizzes/${quiz.id}/students/${row.id}`, { method: 'PUT', body }); await onSaved(); });
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); save(); }}>
      {!live && <><div className="grid gap-5 sm:grid-cols-2"><NumberField label={q('extraMinutes')} value={value.extraMinutes} error={errors.extraMinutes} onChange={(extraMinutes) => set({ extraMinutes: extraMinutes ?? 0 })} /><NumberField label={q('extraAttempts')} value={value.extraAttempts} error={errors.extraAttempts} onChange={(extraAttempts) => set({ extraAttempts: extraAttempts ?? 0 })} /></div><Field label={q('until')} hint={q('untilHint')} type="datetime-local" value={toBakuInput(value.until)} error={errors.until} onChange={(event) => set({ until: fromBakuInput(event.target.value) })} /></>}
      <Check checked={value.excused} onChange={(event) => set({ excused: event.target.checked })}>{t('excuse')}</Check>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button type="submit" className="justify-self-start" loading={draft.busy} disabled={!draft.dirty}>{q('save')}</Button>
    </form>
  );
}
function StudentExtra({ quiz, row, reload }: { quiz: TeacherQuiz; row: QuizStudentRow; reload: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const [open, setOpen] = useState(false);
  return <Modal trigger={<Button variant="quiet" aria-label={q('extraFor', { name: row.name })}>{q(quiz.mode === 'LIVE' ? 'excuseButton' : 'extra')}</Button>} title={row.name} text={q(quiz.mode === 'LIVE' ? 'excuseText' : 'extraText')} open={open} onOpenChange={setOpen}><StudentForm quiz={quiz} row={row} onSaved={async () => { await reload(); setOpen(false); }} /></Modal>;
}

function AttemptLink({ attempt, name, max }: { attempt: AttemptRow; name: string; max: number }) {
  const { q } = useQuiz();
  const course = useCourse();
  if (!attempt.submittedAt) return <span className="inline-flex min-h-11 items-center text-warn">{q('writing')}</span>;
  return <Link href={`/muellim/cehd/${attempt.id}`} aria-label={q('attemptOf', { name, number: attempt.number })} className="nums inline-flex min-h-11 items-center underline">{attempt.points === null ? q('check') : `${course.points(attempt.points)} / ${course.points(max)}`}</Link>;
}

function ReviewSwitch({ quiz, reload }: { quiz: TeacherQuiz; reload: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = async (review: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/teacher/quizzes/${quiz.id}/review`, { method: 'PUT', body: { review } });
      await reload();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return <div className="grid gap-3"><Check checked={quiz.review} disabled={busy || quiz.archived} onChange={(event) => void set(event.target.checked)}>{q('review')}</Check><p className="text-muted">{q(quiz.review && quiz.finished ? 'reviewOpen' : quiz.review ? 'reviewWaits' : 'reviewClosed')}</p>{error && <Notice tone="bad">{error}</Notice>}</div>;
}

export function QuizPage({ id }: { id: string }) {
  const { q, mode } = useQuiz();
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const query = useTeacherQuiz(id);
  return (
    <Loadable query={query}>
      {(quiz) => {
        const reload = async () => { await Promise.all([query.refetch(), queries.invalidateQueries({ queryKey: ['journal', quiz.group.id] })]); };
        const remove = async () => { await api(`/teacher/assignments/${id}`, { method: 'DELETE' }); await queries.invalidateQueries({ queryKey: ['works', quiz.group.id] }); router.push(`/muellim/qrup/${quiz.group.id}/tapsiriqlar`); };
        const live = quiz.mode === 'LIVE';
        const facts = [mode(quiz.mode), q('questionCount', { count: quiz.count }), t('pointCount', { points: course.points(quiz.maxPoints) }), ...(quiz.minutes ? [q('minuteCount', { count: quiz.minutes })] : []), t(live ? 'held' : 'due', { date: dateTime(quiz.dueAt) })];
        const used = quiz.locked || quiz.rows.some((row) => row.state === 'excused');
        return (
          <>
            <BackLink href={`/muellim/qrup/${quiz.group.id}/tapsiriqlar`}>{t('toGroup', { name: quiz.group.name })}</BackLink>
            <PageHead title={quiz.title} text={facts.join('. ')}>
              <div className="flex flex-wrap gap-3">
                {live && quiz.published && !quiz.archived && quiz.live !== 'ENDED' && <Button asChild><Link href={`/muellim/quiz/${id}/canli`}>{q(quiz.live === 'IDLE' ? 'openBoard' : 'backToBoard')}</Link></Button>}
                {quiz.rows.some((row) => row.attempts.some((attempt) => attempt.submittedAt)) && <Button asChild variant="secondary"><Link href={`/muellim/quiz/${id}/analiz`}>{q('analysis')}</Link></Button>}
                {!quiz.archived && <Button asChild variant="secondary"><Link href={`/muellim/quiz/${id}/redakte`}>{t('edit')}</Link></Button>}
                {!quiz.archived && !used && <Confirm label={t('delete')} title={q('deleteQuiz')} text={q('deleteQuizText')} action={remove} />}
              </div>
            </PageHead>
            {!quiz.published && <Notice className="mb-6">{t('draftText')}</Notice>}
            {quiz.published && (
              <Section title={q('results')} text={quiz.proctor ? q('signalsText') : undefined}>
                {!quiz.rows.length ? <Empty title={t('noStudents')} text={t('noStudentsText')} /> : (
                  <Table label={q('results')} head={[t('student'), t('state'), q('attemptsHead'), ...(quiz.proctor ? [q('signalsHead')] : []), t('grade'), t('actions')]}>
                    {quiz.rows.map((row) => {
                      const signals = row.attempts.reduce((sum, attempt) => sum + attempt.signals, 0);
                      return (
                        <tr key={row.id} className="border-b border-line">
                          <th scope="row" className="py-2 pr-4 font-semibold">{row.name}{(row.extra.extraMinutes > 0 || row.extra.extraAttempts > 0 || row.extra.until) && <span className="block font-normal text-muted">{[row.extra.extraMinutes > 0 && q('plusMinutes', { count: row.extra.extraMinutes }), row.extra.extraAttempts > 0 && q('plusAttempts', { count: row.extra.extraAttempts }), row.extra.until && q('untilNote', { date: dateTime(row.extra.until) })].filter(Boolean).join(', ')}</span>}</th>
                          <td className="pr-4"><StateTag state={row.state} /></td>
                          <td className="pr-4"><span className="flex flex-wrap gap-x-4">{row.attempts.length ? row.attempts.map((attempt) => <AttemptLink key={attempt.id} attempt={attempt} name={row.name} max={quiz.maxPoints} />) : <span className="text-muted">–</span>}</span></td>
                          {quiz.proctor && <td className="pr-4">{signals ? <span className="text-warn">{q('signalCount', { count: signals })}</span> : <span className="text-muted">–</span>}</td>}
                          <td className="pr-4 whitespace-nowrap">{row.percent === null ? <span className="text-muted">–</span> : course.score(row.percent, quiz.scale)}</td>
                          <td>{!quiz.archived && <StudentExtra quiz={quiz} row={row} reload={reload} />}</td>
                        </tr>
                      );
                    })}
                  </Table>
                )}
              </Section>
            )}
            {quiz.published && <Section title={q('reviewTitle')}><ReviewSwitch quiz={quiz} reload={query.refetch} /></Section>}
            {quiz.text && <Section title={q('rules')}><LongText className="text-lg">{quiz.text}</LongText></Section>}
            <Section title={q('questions')} text={quiz.pools.length ? quiz.pools.map((pool, index) => `${pool.name}: ${q('poolText', { take: pool.take, count: quiz.questions.filter((item) => item.pool === index).length })}`).join(' ') : undefined}>
              <ol className={LIST}>{quiz.questions.map((item, index) => <li key={item.id} className="border-b border-line"><details><summary className="flex cursor-pointer items-start gap-4 py-3"><span className="nums w-7 shrink-0 text-lg font-bold">{index + 1}.</span><span className="min-w-0 flex-1"><QuestionLine question={item.question} /></span><span className="nums shrink-0">{t('pointCount', { points: course.points(item.points) })}</span></summary><div className="pb-5 pl-11 text-lg"><p className="mb-1 text-base text-muted">{q('rightAnswer')}</p><Solution answer={item.question.answer} file={item.file} /></div></details></li>)}</ol>
            </Section>
          </>
        );
      }}
    </Loadable>
  );
}

// Analiz

const Bar = ({ percent }: { percent: number }) => <span aria-hidden className="block h-2 w-full bg-line/40"><span className="block h-full bg-accent" style={{ width: `${percent}%` }} /></span>;
export function AnalysisPage({ id }: { id: string }) {
  const { q, type } = useQuiz();
  const course = useCourse();
  const quiz = useTeacherQuiz(id);
  const query = useQuery({ queryKey: ['quiz-analysis', id], queryFn: () => api<QuizAnalysis>(`/teacher/quizzes/${id}/analysis`), staleTime: 0 });
  const [hardest, setHardest] = useState(true);
  const percent = (value: number) => `${course.points(value)}%`;
  return (
    <>
      <BackLink href={`/muellim/quiz/${id}`}>{quiz.data?.title ?? q('backToQuiz')}</BackLink>
      <PageHead title={q('analysis')} text={query.data && q('analysisText', { count: query.data.attempts })} />
      <Loadable query={query}>
        {(data) => !data.attempts ? <Empty title={q('noAnalysis')} text={q('noAnalysisText')} /> : (
          <>
            {data.topics.length > 0 && <Section title={q('byTopic')} text={q('byTopicText')}><ul className={LIST}>{data.topics.map((item) => <li key={item.topic} className="grid gap-2 border-b border-line py-3"><p className="flex justify-between gap-4 text-lg"><span className="min-w-0 break-words"><b>{item.topic}</b> <span className="text-base text-muted">{q('questionCount', { count: item.count })}</span></span><b className="nums">{percent(item.percent)}</b></p><Bar percent={item.percent} /></li>)}</ul></Section>}
            <Section title={q('byQuestion')} text={q('byQuestionText')}>
              <Check checked={hardest} onChange={(event) => setHardest(event.target.checked)}>{q('hardestFirst')}</Check>
              <ol className={LIST}>
                {data.questions.map((item, index) => ({ item, index })).toSorted((a, b) => (hardest ? (a.item.percent ?? 101) - (b.item.percent ?? 101) : 0)).map(({ item, index }) => (
                  <li key={item.id} className="grid gap-2 border-b border-line py-4">
                    <div className="flex justify-between gap-6 text-lg"><p className="min-w-0"><span className="nums font-bold">{index + 1}. </span><Rich className="line-clamp-3 font-semibold">{item.text}</Rich></p><b className="nums">{item.percent === null ? '–' : percent(item.percent)}</b></div>
                    {item.percent !== null && <Bar percent={item.percent} />}
                    <p className="text-muted">{[type(item.type), item.topic, item.percent === null ? q('notChecked') : q('rightCount', { right: item.right, count: item.count })].filter(Boolean).join(', ')}</p>
                    {item.wrong && <p>{q('topWrong')} <b><Rich>{item.wrong.text}</Rich></b> <span className="nums text-muted">({q('times', { count: item.wrong.count })})</span></p>}
                  </li>
                ))}
              </ol>
            </Section>
          </>
        )}
      </Loadable>
    </>
  );
}

// Bir cəhd

function Grading({ data, onSaved }: { data: TeacherAttempt; onSaved: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const course = useCourse();
  const [done, setDone] = useState<string | null>(null);
  const initial = Object.fromEntries(data.answers.map((answer) => [answer.question.id, { points: answer.points, feedback: answer.feedback }]));
  const { value, change, errors, ...draft } = useDraft(initial);
  const changed = data.answers.map((answer) => answer.question.id).filter((id) => JSON.stringify(value[id]) !== JSON.stringify(initial[id]));
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(attemptGradesSchema, async (body) => { await api(`/teacher/attempts/${data.id}/grades`, { method: 'PUT', body }); await onSaved(); }, { grades: changed.map((questionId) => ({ questionId, points: value[questionId]!.points ?? Number.NaN, feedback: value[questionId]!.feedback })) });
    if (ok) setDone(course.t('gradeSaved')); else focusFirstError();
  };
  const set = (id: string, next: Partial<{ points: number | null; feedback: string }>) => change((current) => ({ ...current, [id]: { ...current[id]!, ...next } }));
  return (
    <>
      <Review answers={data.answers}>
        {({ question }) => {
          const max = course.t('outOf', { max: course.points(question.points) });
          return !data.archived && <div className="grid gap-4 sm:grid-cols-[9rem_1fr]"><NumberField label={max} value={value[question.id]!.points} error={errors[`points.${question.id}`] ?? errors[`grades.${changed.indexOf(question.id)}.points`]} onChange={(points) => set(question.id, { points })} /><TextField label={course.t('feedback')} rows={1} maxLength={3000} value={value[question.id]!.feedback} onChange={(event) => set(question.id, { feedback: event.target.value })} /></div>;
        }}
      </Review>
      {!data.archived && <SaveBar dirty={changed.length > 0} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />}
      {done && data.next && <Button asChild variant="secondary" className="mt-6"><Link href={`/muellim/cehd/${data.next}`}>{q('nextAttempt')}</Link></Button>}
    </>
  );
}

export function AttemptPage({ id }: { id: string }) {
  const { q, signal } = useQuiz();
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  const { time } = useDates();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ['attempt', id], queryFn: () => api<TeacherAttempt>(`/teacher/attempts/${id}`), refetchOnWindowFocus: false, staleTime: 0 });
  return (
    <Loadable query={query}>
      {(data) => {
        const { quiz } = data;
        const saved = async () => { await Promise.all([query.refetch(), ...[['quiz', quiz.id], ['works', quiz.group.id], ['journal', quiz.group.id], ['report', quiz.group.id], ['teacher'], ['quiz-analysis', quiz.id]].map((queryKey) => queries.invalidateQueries({ queryKey }))]); };
        return (
          <>
            <BackLink href={`/muellim/quiz/${quiz.id}`}>{quiz.title}</BackLink>
            <PageHead title={data.student.name} text={`${q('attemptNumber', { number: data.number })}. ${data.submittedAt ? q(data.auto ? 'autoSubmitted' : 'submitted', { date: dateTime(data.submittedAt) }) : q('writing')}`}>{data.points !== null && <p className="display nums text-5xl">{course.points(data.points)} / {course.points(quiz.maxPoints)}</p>}</PageHead>
            {quiz.proctor && <Section title={q('journal')} text={q('journalText')}>{data.events.length ? <ul className={LIST}>{PROCTOR_KINDS.map((kind) => ({ kind, own: data.events.filter((event) => event.kind === kind) })).filter(({ own }) => own.length).map(({ kind, own }) => <li key={kind} className="border-b border-line py-3"><p className="text-lg font-semibold">{signal(kind)}: <span className="nums">{own.length}</span></p><p className="nums text-muted">{own.slice(0, 30).map((event) => time(event.at)).join(', ')}{own.length > 30 && '...'}</p></li>)}</ul> : <p className="text-muted">{q('noSignals')}</p>}</Section>}
            {data.submittedAt ? <Section title={t('answers')}><Grading key={data.id} data={data} onSaved={saved} /></Section> : <Empty title={q('writing')} text={q('writingText')} />}
          </>
        );
      }}
    </Loadable>
  );
}
