'use client';

import { paperPoints, QUIZ_MODES, type QuizInput, quizInputSchema, type QuizMode, type TeacherQuiz } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { useCourse } from '@/lib/use-course';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useQuiz } from '@/lib/use-quiz';
import { BackLink, move, RowTools, SaveBar } from '../admin/form-parts';
import { LIST } from '../courses/parts';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Choice } from '../ui/choice';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { BankPicker, QuestionLine } from './bank';
import { bare, emptyQuestion, partId, QuestionForm, type QuestionDraft } from './question-form';

type PaperRow = { key: string; points: number; question: QuestionDraft };
type Pool = { key: string; name: string; take: number; points: number; questions: QuestionDraft[] };
type Draft = Omit<QuizInput, 'paper' | 'dueAt'> & { dueAt: string | null; questions: PaperRow[]; pools: Pool[] };
const EMPTY: Draft = { title: '', text: '', mode: 'FREE', opensAt: null, dueAt: null, minutes: null, attempts: 1, shuffleQuestions: true, shuffleOptions: true, proctor: true, teams: 0, goal: 70, seconds: 30, questions: [], pools: [], published: false };

function draftOf(quiz: TeacherQuiz): Draft {
  const questions = quiz.questions.map(({ id, pool, points, file, question }) => ({ key: id, pool, points, question: { ...question, file } }));
  return { title: quiz.title, text: quiz.text, ...quiz.settings, published: quiz.published, questions: questions.filter((item) => item.pool === null).map(({ key, points, question }) => ({ key, points, question })), pools: quiz.pools.map((pool, index) => ({ key: String(index), ...pool, questions: questions.filter((item) => item.pool === index).map((item) => item.question) })) };
}

/** Quizin sualları: bankdan seçilir və ya yerində yazılır. */
function Paper({ value, onChange, errors, live }: { value: Pick<Draft, 'questions' | 'pools'>; onChange: (change: (current: Pick<Draft, 'questions' | 'pools'>) => Partial<Draft>) => void; errors: Record<string, string>; live: boolean }) {
  const { q } = useQuiz();
  const course = useCourse();
  const [open, setOpen] = useState<{ kind: 'bank' | 'new' | 'edit' | 'pool'; key?: string } | null>(null);
  const [keep, setKeep] = useState(true);
  const queries = useQueryClient();
  const taken = [...value.questions.map((row) => row.question), ...value.pools.flatMap((pool) => pool.questions)];
  const last = value.questions.at(-1);
  const setRow = (key: string, change: Partial<PaperRow>) => onChange((current) => ({ questions: current.questions.map((row) => (row.key === key ? { ...row, ...change } : row)) }));
  const setPool = (key: string, change: Partial<Pool>) => onChange((current) => ({ pools: current.pools.map((pool) => (pool.key === key ? { ...pool, ...change } : pool)) }));
  const append = (questions: QuestionDraft[]) => onChange((current) => ({ questions: [...current.questions, ...questions.map((question) => ({ key: partId(), points: last?.points ?? 1, question }))] }));
  const add = (questions: QuestionDraft[]) => { append(questions); setOpen(null); };
  const write = async (question: QuestionDraft) => {
    if (keep) {
      await api('/teacher/bank', { method: 'POST', body: bare(question) });
      await queries.invalidateQueries({ queryKey: ['bank'] });
    }
    // Sual yazılana qədər başqa bölmə açılıbsa, o açıq qalır.
    append([question]);
    setOpen((current) => (current?.kind === 'new' ? null : current));
  };
  const box = (children: ReactNode) => <div className="border border-line p-5 sm:p-8">{children}</div>;
  const count = value.questions.length + value.pools.reduce((sum, pool) => sum + (pool.take || 0), 0);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {count > 0 && <p className="nums text-lg font-semibold" role="status">{q('paperSum', { count, points: course.points(paperPoints({ questions: value.questions.map((row) => ({ points: row.points || 0 })), pools: value.pools.map((pool) => ({ take: pool.take || 0, points: pool.points || 0 })) })) })}</p>}
      {value.questions.length > 0 && (
        <ol className={LIST}>
          {value.questions.map((row, index) => (
            <li key={row.key} className="border-b border-line py-4">
              <div className="flex flex-col gap-x-5 gap-y-3 sm:flex-row sm:items-start">
                <span className="nums w-7 shrink-0 pt-0.5 text-lg font-bold">{index + 1}.</span>
                <div className="min-w-0 flex-1"><QuestionLine question={row.question} /><Button variant="quiet" className="-ml-3" aria-expanded={open?.kind === 'edit' && open.key === row.key} onClick={() => setOpen({ kind: 'edit', key: row.key })}>{q('edit')}</Button></div>
                <div className="flex items-end gap-2"><NumberField className="w-20" label={q('points')} value={row.points} error={errors[`paper.questions.${index}.points`]} onChange={(points) => setRow(row.key, { points: points ?? Number.NaN })} /><RowTools name={q('questionNumber', { number: index + 1 })} index={index} count={value.questions.length} onMove={(to) => onChange((current) => ({ questions: move(current.questions, index, to) }))} onRemove={() => onChange((current) => ({ questions: current.questions.filter((item) => item.key !== row.key) }))} /></div>
              </div>
              {open?.kind === 'edit' && open.key === row.key && <div className="mt-4">{box(<QuestionForm initial={row.question} submit={q('apply')} onSave={async (question) => { setRow(row.key, { question }); setOpen(null); }} onClose={() => setOpen(null)} />)}</div>}
            </li>
          ))}
        </ol>
      )}
      {value.pools.map((pool, index) => (
        <div key={pool.key} className="grid grid-cols-[minmax(0,1fr)] gap-4 border border-line p-5 sm:p-8">
          <div className="flex items-start justify-between gap-4"><div><h3 className="text-2xl">{pool.name || q('pool', { number: index + 1 })}</h3><p className="mt-2 text-muted">{q('poolText', { take: pool.take || 0, count: pool.questions.length })}</p></div><RowTools name={pool.name || q('pool', { number: index + 1 })} index={index} count={value.pools.length} onRemove={() => onChange((current) => ({ pools: current.pools.filter((item) => item.key !== pool.key) }))} /></div>
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem_9rem]"><Field label={q('poolName')} maxLength={80} value={pool.name} error={errors[`paper.pools.${index}.name`]} onChange={(event) => setPool(pool.key, { name: event.target.value })} /><NumberField label={q('poolTake')} value={pool.take} error={errors[`paper.pools.${index}.take`]} onChange={(take) => setPool(pool.key, { take: take ?? Number.NaN })} /><NumberField label={q('pointsEach')} value={pool.points} error={errors[`paper.pools.${index}.points`]} onChange={(points) => setPool(pool.key, { points: points ?? Number.NaN })} /></div>
          {pool.questions.length > 0 && <details><summary className="min-h-11 cursor-pointer py-2 font-medium">{q('showQuestions', { count: pool.questions.length })}</summary><ol className={LIST}>{pool.questions.map((question, position) => <li key={position} className="flex items-start justify-between gap-4 border-b border-line py-3"><QuestionLine question={question} /><RowTools name={q('questionNumber', { number: position + 1 })} index={position} count={pool.questions.length} onRemove={() => setPool(pool.key, { questions: pool.questions.filter((_, other) => other !== position) })} /></li>)}</ol></details>}
          {errors[`paper.pools.${index}.questions`] && <Notice tone="bad">{errors[`paper.pools.${index}.questions`]}</Notice>}
          {open?.kind === 'pool' && open.key === pool.key ? <BankPicker taken={taken} onClose={() => setOpen(null)} onAdd={(questions) => { setPool(pool.key, { questions: [...pool.questions, ...questions] }); setOpen(null); }} /> : <Button variant="secondary" className="justify-self-start" onClick={() => setOpen({ kind: 'pool', key: pool.key })}>{q('fillPool')}</Button>}
        </div>
      ))}
      {errors['paper.questions'] && <Notice tone="bad">{errors['paper.questions']}</Notice>}
      {errors['paper.pools'] && <Notice tone="bad">{errors['paper.pools']}</Notice>}
      {open?.kind === 'bank' && <BankPicker taken={taken} onAdd={add} onClose={() => setOpen(null)} />}
      {open?.kind === 'new' && box(<div className="grid gap-6"><h3 className="text-2xl">{q('newQuestion')}</h3><Check checked={keep} onChange={(event) => setKeep(event.target.checked)}>{q('keepInBank')}</Check><QuestionForm initial={emptyQuestion(last?.question.topic)} submit={q('addQuestion')} onSave={write} onClose={() => setOpen(null)} /></div>)}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setOpen({ kind: 'bank' })}>{q('fromBank')}</Button>
        <Button variant="secondary" onClick={() => setOpen({ kind: 'new' })}>{q('writeNew')}</Button>
        {!live && <Button variant="secondary" onClick={() => { const key = partId(); onChange((current) => ({ pools: [...current.pools, { key, name: '', take: 5, points: 1, questions: [] }] })); setOpen({ kind: 'pool', key }); }}>{q('addPool')}</Button>}
      </div>
      {!live && <p className="text-sm text-muted">{q('poolHint')}</p>}
    </div>
  );
}

function QuizForm({ id, groupId, initial, locked }: { id: string | null; groupId: string; initial: Draft; locked: boolean }) {
  const { q, mode } = useQuiz();
  const course = useCourse();
  const router = useRouter();
  const queries = useQueryClient();
  const { value, set, change, errors, ...draft } = useDraft(initial);
  const live = value.mode === 'LIVE';
  const save = async (published: boolean) => {
    const { questions, pools, ...rest } = value;
    const paper = locked ? null : { questions: questions.map(({ points, question }) => ({ points, question: bare(question) })), pools: pools.map(({ name, take, points, questions: list }) => ({ name, take, points, questions: list.map(bare) })) };
    const ok = await draft.submit(quizInputSchema, async (body) => {
      const { id: saved } = id ? { id } : await api<{ id: string }>(`/teacher/groups/${groupId}/quizzes`, { method: 'POST', body });
      if (id) await api(`/teacher/quizzes/${id}`, { method: 'PUT', body });
      await Promise.all([['works', groupId], ['journal', groupId], ['quiz', saved], ['teacher']].map((queryKey) => queries.invalidateQueries({ queryKey })));
      router.push(`/muellim/quiz/${saved}`);
    }, { ...rest, published, paper });
    if (!ok) focusFirstError();
  };
  const date = (key: 'opensAt' | 'dueAt', label: string, hint?: string) => <Field label={label} hint={hint} type="datetime-local" value={toBakuInput(value[key])} error={errors[key]} onChange={(event) => set({ [key]: fromBakuInput(event.target.value) })} />;
  return (
    <>
      <Section title={q('about')}>
        <div className="grid gap-5">
          <Field label={q('title')} maxLength={200} value={value.title} error={errors.title} onChange={(event) => set({ title: event.target.value })} />
          <TextField label={q('rules')} hint={q('rulesHint')} maxLength={10_000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
        </div>
      </Section>
      <Section title={q('modeTitle')} text={locked ? q('modeLocked') : undefined}>
        <div className="grid gap-5">
          <fieldset disabled={locked}><Choice<QuizMode> legend={q('modeLegend')} name="mode" value={value.mode} onChange={(next) => set({ mode: next })} options={QUIZ_MODES.map((name) => ({ value: name, label: mode(name) }))} /></fieldset>
          <p className="max-w-[65ch] text-muted">{q(`modeText.${value.mode}`)}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {!live && date('opensAt', q('opensAt'), value.mode === 'FREE' ? q('opensHint') : undefined)}
            {date('dueAt', q(live ? 'plannedAt' : 'closesAt'), live ? q('plannedHint') : q('closesHint'))}
            {!live && <NumberField label={q('minutes')} hint={q(value.mode === 'EXAM' ? 'minutesHint' : 'minutesFree')} value={value.minutes} error={errors.minutes} onChange={(minutes) => set({ minutes })} />}
            {!live && <NumberField label={q('attempts')} hint={q('attemptsHint')} value={value.attempts} error={errors.attempts} onChange={(attempts) => set({ attempts: attempts ?? Number.NaN })} />}
            {live && <NumberField label={q('seconds')} hint={q('secondsHint')} value={value.seconds} error={errors.seconds} onChange={(seconds) => set({ seconds })} />}
          </div>
          <div>
            {!live && <Check checked={value.shuffleQuestions} onChange={(event) => set({ shuffleQuestions: event.target.checked })}>{q('shuffleQuestions')}</Check>}
            <Check checked={value.shuffleOptions} onChange={(event) => set({ shuffleOptions: event.target.checked })}>{q('shuffleOptions')}</Check>
            {value.mode === 'EXAM' && <><Check checked={value.proctor} onChange={(event) => set({ proctor: event.target.checked })}>{q('proctor')}</Check><p className="max-w-[65ch] text-sm text-muted">{q('proctorHint')}</p></>}
          </div>
        </div>
      </Section>
      {live && <Section title={q('teamTitle')} text={q('teamText')}><div className="grid gap-5 sm:grid-cols-2"><SelectField label={q('teams')} value={value.teams} onChange={(event) => set({ teams: Number(event.target.value) })}><option value={0}>{q('noTeams')}</option>{[2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{q('teamCount', { count })}</option>)}</SelectField>{value.teams > 0 && <NumberField label={q('goal')} hint={q('goalHint')} value={value.goal} error={errors.goal} onChange={(goal) => set({ goal: goal ?? Number.NaN })} />}</div></Section>}
      <Section title={q('questions')} text={locked ? undefined : q('questionsText')}>{locked ? <p className="text-muted">{q('paperLocked')}</p> : <Paper live={live} value={value} errors={errors} onChange={(update) => { change((current) => ({ ...current, ...update(current) })); draft.forget(['paper']); }} />}</Section>
      {initial.published ? <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={null} onSave={() => void save(true)} /> : (
        <div className="save-bar sticky bottom-0 z-20 -mx-5 flex flex-wrap items-center gap-3 border-t border-line bg-bg px-5 py-3 sm:-mx-10 sm:px-10"><Button loading={draft.busy} onClick={() => void save(true)}>{course.t('publishWork')}</Button><Button variant="secondary" disabled={draft.busy} onClick={() => void save(false)}>{course.t('saveDraft')}</Button>{draft.failure && <Notice tone="bad" className="py-2">{draft.failure}</Notice>}</div>
      )}
    </>
  );
}

export const useTeacherQuiz = (id: string) => useQuery({ queryKey: ['quiz', id], queryFn: () => api<TeacherQuiz>(`/teacher/quizzes/${id}`) });
export function NewQuiz({ groupId }: { groupId: string }) {
  const { q } = useQuiz();
  const { t } = useCourse();
  return <><BackLink href={`/muellim/qrup/${groupId}/tapsiriqlar`}>{t('toWorks')}</BackLink><PageHead title={q('newQuiz')} /><QuizForm id={null} groupId={groupId} initial={EMPTY} locked={false} /></>;
}
export function EditQuiz({ id }: { id: string }) {
  const { q } = useQuiz();
  const query = useQuery({ queryKey: ['quiz', id, 'edit'], queryFn: () => api<TeacherQuiz>(`/teacher/quizzes/${id}`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <Loadable query={query}>{(quiz) => <><BackLink href={`/muellim/quiz/${id}`}>{quiz.title}</BackLink><PageHead title={q('editQuiz')} /><QuizForm id={id} groupId={quiz.group.id} initial={draftOf(quiz)} locked={quiz.locked} /></>}</Loadable>;
}
