'use client';

import { type AssignmentInput, assignmentInputSchema, type CourseFileRef, type GradeInput, gradeInputSchema, LATE_POLICIES, returnSchema, type RubricRow, scoresInputSchema, type TeacherSubmission, type TeacherWork, type TeacherWorkRow, WORK_CATEGORIES } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { useCourse } from '@/lib/use-course';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { useQuiz, workHref } from '@/lib/use-quiz';
import { BackLink, Rows, SaveBar } from '../admin/form-parts';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Choice } from '../ui/choice';
import { Confirm } from '../ui/confirm';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { Empty, Table } from '../ui/table';
import { FilePicker, Files, NotesEditor } from './files';
import { useGroup } from './group';
import { LIST, LongText, StateTag } from './parts';

export function TeacherWorks() {
  const course = useCourse();
  const { q } = useQuiz();
  const { t } = course;
  const { dateTime } = useLabels();
  const group = useGroup();
  const works = useQuery({ queryKey: ['works', group.id], queryFn: () => api<TeacherWorkRow[]>(`/teacher/groups/${group.id}/assignments`) });
  return (
    <div className="grid gap-8">
      {!group.archived && <div className="flex flex-wrap gap-3"><Button asChild><Link href={`/muellim/tapsiriq/yeni?qrup=${group.id}`}>{t('newWork')}</Link></Button><Button asChild variant="secondary"><Link href={`/muellim/quiz/yeni?qrup=${group.id}`}>{q('newQuiz')}</Link></Button></div>}
      <Loadable query={works}>
        {(rows) => !rows.length ? <Empty title={t('noWorks')} text={t('noWorksTeacher')} /> : (
          <ul className={LIST}>
            {rows.map((work) => (
              <li key={work.id} className="border-b border-line">
                <Link href={workHref('muellim', work)} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:underline">
                  <span className="min-w-0"><span className="block text-lg font-semibold break-words">{work.title}</span><span className="text-muted">{course.category(work.category)}. {t('due', { date: dateTime(work.dueAt) })}</span></span>
                  <span className="nums">{!work.published ? <span className="text-muted">{t('draft')}</span> : <>{work.pending > 0 && <span className="font-medium text-warn">{t('pendingCount', { count: work.pending })}, </span>}{t('gradedCount', { graded: work.graded, count: work.students })}</>}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </div>
  );
}

type WorkDraft = Omit<AssignmentInput, 'fileIds' | 'dueAt'> & { dueAt: string | null; files: CourseFileRef[] };
const EMPTY_WORK: WorkDraft = { title: '', text: '', category: 'ASSIGNMENT', online: true, dueAt: null, maxPoints: 100, latePolicy: 'ACCEPT', latePenalty: 0, rubric: [], files: [], published: false };

function WorkForm({ id, groupId, initial, hasGrades }: { id: string | null; groupId: string; initial: WorkDraft; hasGrades: boolean }) {
  const course = useCourse();
  const { t } = course;
  const router = useRouter();
  const queries = useQueryClient();
  const { value, set, change, errors, ...draft } = useDraft(initial);
  const save = async (published: boolean) => {
    const { files, ...rest } = value;
    const input = { ...rest, latePenalty: value.latePolicy === 'PENALTY' ? value.latePenalty : 0, published, fileIds: files.map((file) => file.id) };
    const ok = await draft.submit(assignmentInputSchema, async (body) => {
      const work = id ? { id } : null;
      if (id) await api(`/teacher/assignments/${id}`, { method: 'PUT', body });
      const { id: saved } = work ?? (await api<{ id: string }>(`/teacher/groups/${groupId}/assignments`, { method: 'POST', body }));
      await Promise.all([['works', groupId], ['journal', groupId], ['work', saved], ['teacher']].map((queryKey) => queries.invalidateQueries({ queryKey })));
      router.push(`/muellim/tapsiriq/${saved}`);
    }, input);
    if (!ok) focusFirstError();
  };
  const sum = value.rubric.reduce((total, row) => total + (row.points || 0), 0);
  return (
    <>
      <Section title={t('what')}>
        <div className="grid gap-5">
          <Field label={t('workTitle')} maxLength={200} value={value.title} error={errors.title} onChange={(event) => set({ title: event.target.value })} />
          <SelectField label={t('category')} value={value.category} onChange={(event) => set({ category: event.target.value as WorkDraft['category'] })}>{WORK_CATEGORIES.map((item) => <option key={item} value={item}>{course.category(item)}</option>)}</SelectField>
          <Choice legend={t('how')} name="online" value={value.online ? 'online' : 'paper'} onChange={(next) => set({ online: next === 'online' })} options={[{ value: 'online', label: t('online') }, { value: 'paper', label: t('paper') }]} />
          <p className="text-muted">{t(value.online ? 'onlineText' : 'paperText')}</p>
          <TextField label={t('instructions')} maxLength={10_000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
          <FilePicker files={value.files} error={errors.fileIds} onChange={(next) => change((current) => ({ ...current, files: next(current.files) }))} />
        </div>
      </Section>
      <Section title={t('deadline')}>
        <div className="grid gap-5">
          <Field className="max-w-sm" label={t(value.online ? 'dueAt' : 'heldAt')} type="datetime-local" value={toBakuInput(value.dueAt)} error={errors.dueAt} onChange={(event) => set({ dueAt: fromBakuInput(event.target.value) })} />
          {value.online && <SelectField label={t('latePolicy')} value={value.latePolicy} onChange={(event) => set({ latePolicy: event.target.value as WorkDraft['latePolicy'] })}>{LATE_POLICIES.map((item) => <option key={item} value={item}>{t(`late_policy.${item}`)}</option>)}</SelectField>}
          {value.online && value.latePolicy === 'PENALTY' && <NumberField className="max-w-xs" label={t('latePenalty')} hint={t('latePenaltyHint')} value={value.latePenalty} error={errors.latePenalty} onChange={(latePenalty) => set({ latePenalty: latePenalty ?? Number.NaN })} />}
        </div>
      </Section>
      <Section title={t('scoring')} text={hasGrades ? t('scoringLocked') : t('rubricText')}>
        <fieldset disabled={hasGrades} className="grid gap-5">
          {value.rubric.length ? <p className="nums text-lg font-semibold">{t('rubricSum', { points: course.points(sum) })}</p> : <NumberField className="max-w-xs" label={t('maxPoints')} value={value.maxPoints} error={errors.maxPoints} onChange={(maxPoints) => set({ maxPoints: maxPoints ?? Number.NaN })} />}
          <Rows<RubricRow> items={value.rubric} onChange={(rubric) => set({ rubric })} empty={t('noRubric')} add={t('addCriterion')} name={(row, index) => row.title || t('criterion', { number: index + 1 })} create={() => ({ title: '', description: '', points: 10 })}>
            {(row, update, index) => <div className="grid gap-4 sm:grid-cols-[1fr_8rem]"><Field label={t('criterionTitle')} maxLength={120} value={row.title} error={errors[`rubric.${index}.title`]} onChange={(event) => update({ title: event.target.value })} /><NumberField label={t('maxPoints')} value={row.points} error={errors[`rubric.${index}.points`]} onChange={(points) => update({ points: points ?? Number.NaN })} /><Field className="sm:col-span-2" label={t('criterionText')} maxLength={500} value={row.description} error={errors[`rubric.${index}.description`]} onChange={(event) => update({ description: event.target.value })} /></div>}
          </Rows>
        </fieldset>
      </Section>
      {initial.published ? <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={null} onSave={() => void save(true)} /> : (
        <div className="save-bar sticky bottom-0 z-20 -mx-5 flex flex-wrap items-center gap-3 border-t border-line bg-bg px-5 py-3 sm:-mx-10 sm:px-10">
          <Button loading={draft.busy} onClick={() => void save(true)}>{t('publishWork')}</Button><Button variant="secondary" disabled={draft.busy} onClick={() => void save(false)}>{t('saveDraft')}</Button>
          {draft.failure && <Notice tone="bad" className="py-2">{draft.failure}</Notice>}
        </div>
      )}
    </>
  );
}

const useWork = (id: string) => useQuery({ queryKey: ['work', id], queryFn: () => api<TeacherWork>(`/teacher/assignments/${id}`), refetchOnWindowFocus: false });

export function NewWork({ groupId }: { groupId: string }) {
  const { t } = useCourse();
  return <><BackLink href={`/muellim/qrup/${groupId}/tapsiriqlar`}>{t('toWorks')}</BackLink><PageHead title={t('newWork')} /><WorkForm id={null} groupId={groupId} initial={EMPTY_WORK} hasGrades={false} /></>;
}
export function EditWork({ id }: { id: string }) {
  const { t } = useCourse();
  return (
    <Loadable query={useWork(id)}>
      {({ title, text, category, online, dueAt, maxPoints, latePolicy, latePenalty, rubric, files, published, ...work }) => (
        <><BackLink href={`/muellim/tapsiriq/${id}`}>{t('toWork')}</BackLink><PageHead title={t('editWork')} /><WorkForm key={work.id} id={id} groupId={work.group.id} hasGrades={work.hasGrades} initial={{ title, text, category, online, dueAt, maxPoints, latePolicy, latePenalty, rubric, files, published }} /></>
      )}
    </Loadable>
  );
}

export function WorkInfo({ work }: { work: Pick<TeacherWork, 'text' | 'files' | 'rubric'> }) {
  const course = useCourse();
  const { t } = course;
  return (
    <div className="grid gap-6">
      {work.text ? <LongText className="text-lg">{work.text}</LongText> : !work.files.length && <p className="text-muted">{t('noInstructions')}</p>}
      <Files files={work.files} />
      {work.rubric.length > 0 && <div><h3 className="mb-2 text-xl">{t('rubric')}</h3><ul className={LIST}>{work.rubric.map((row, index) => <li key={index} className="flex min-h-12 items-start justify-between gap-6 border-b border-line py-3"><span className="min-w-0"><span className="font-semibold break-words">{row.title}</span>{row.description && <span className="block text-muted">{row.description}</span>}</span><span className="nums shrink-0">{t('pointCount', { points: course.points(row.points) })}</span></li>)}</ul></div>}
    </div>
  );
}

/** Kağız üzərindəki iş: bütün qrupun balı bir cədvəldə. */
function PaperScores({ work, reload }: { work: TeacherWork; reload: () => Promise<unknown> }) {
  const course = useCourse();
  const { t } = course;
  const [done, setDone] = useState(false);
  const { value, change, errors, ...draft } = useDraft({ scores: work.rows.map((row) => ({ studentId: row.id, points: row.points, excused: row.state === 'excused' })) });
  const save = async () => {
    setDone(false);
    const ok = await draft.submit(scoresInputSchema, async (body) => { await api(`/teacher/assignments/${work.id}/scores`, { method: 'PUT', body }); await reload(); });
    if (ok) setDone(true); else focusFirstError();
  };
  const set = (index: number, next: Partial<(typeof value.scores)[number]>) => change((current) => ({ scores: current.scores.map((row, position) => (position === index ? { ...row, ...next } : row)) }));
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <ul className={LIST}>
        {work.rows.map((row, index) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3">
            <span className="min-w-40 font-semibold">{row.name}</span>
            <span className="flex flex-wrap items-end gap-5"><Check checked={value.scores[index]!.excused} disabled={work.archived} onChange={(event) => set(index, { excused: event.target.checked, points: null })}>{t('excused')}</Check><NumberField className="w-36" label={t('outOf', { max: course.points(work.maxPoints) })} aria-label={`${row.name}, ${t('outOf', { max: course.points(work.maxPoints) })}`} disabled={work.archived || value.scores[index]!.excused} value={value.scores[index]!.points} error={errors[`scores.${row.id}`] ?? errors[`scores.${index}.points`]} onChange={(points) => set(index, { points })} /></span>
          </li>
        ))}
      </ul>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      {done && !draft.dirty && <Notice tone="good">{t('scoresSaved')}</Notice>}
      {!work.archived && <Button type="submit" className="justify-self-start" loading={draft.busy} disabled={!draft.dirty}>{t('saveScores')}</Button>}
    </form>
  );
}

export function WorkPage({ id }: { id: string }) {
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const query = useWork(id);
  return (
    <Loadable query={query}>
      {(work) => {
        const remove = async () => { await api(`/teacher/assignments/${id}`, { method: 'DELETE' }); await queries.invalidateQueries({ queryKey: ['works', work.group.id] }); router.push(`/muellim/qrup/${work.group.id}/tapsiriqlar`); };
        const used = work.rows.some((row) => row.submittedAt || row.state === 'graded' || row.state === 'excused');
        return (
          <>
            <BackLink href={`/muellim/qrup/${work.group.id}/tapsiriqlar`}>{t('toGroup', { name: work.group.name })}</BackLink>
            <PageHead title={work.title} text={`${course.category(work.category)}. ${t(work.online ? 'due' : 'held', { date: dateTime(work.dueAt) })}. ${t('pointCount', { points: course.points(work.maxPoints) })}`}>{!work.archived && <div className="flex flex-wrap gap-3"><Button asChild variant="secondary"><Link href={`/muellim/tapsiriq/${id}/redakte`}>{t('edit')}</Link></Button>{!used && <Confirm label={t('delete')} title={t('deleteWork')} text={t('deleteWorkText')} action={remove} />}</div>}</PageHead>
            {!work.published && <Notice className="mb-6">{t('draftText')}</Notice>}
            {work.published && (
              <Section title={t(work.online ? 'answers' : 'scores')} text={work.online ? undefined : t('scoresText')}>
                {!work.rows.length ? <Empty title={t('noStudents')} text={t('noStudentsText')} /> : !work.online ? <PaperScores work={work} reload={query.refetch} /> : (
                  <Table label={t('answers')} head={[t('student'), t('state'), t('submitted'), t('grade')]}>
                    {work.rows.map((row) => <tr key={row.id} className="border-b border-line"><th scope="row" className="pr-4"><Link href={`/muellim/tapsiriq/${id}/sagird/${row.id}`} className="inline-flex min-h-12 items-center font-semibold hover:underline">{row.name}</Link></th><td className="pr-4"><StateTag state={row.state} late={row.late} /></td><td className="pr-4 whitespace-nowrap">{row.submittedAt ? dateTime(row.submittedAt) : <span className="text-muted">–</span>}</td><td className="whitespace-nowrap">{row.percent === null ? <span className="text-muted">–</span> : course.score(row.percent, work.scale)}</td></tr>)}
                  </Table>
                )}
              </Section>
            )}
            <Section title={t('instructions')}><WorkInfo work={work} /></Section>
          </>
        );
      }}
    </Loadable>
  );
}

function GradeForm({ data, onSaved }: { data: TeacherSubmission; onSaved: (text: string) => Promise<unknown> }) {
  const course = useCourse();
  const { t } = course;
  const { work, student, submission } = data;
  const path = `/teacher/assignments/${work.id}/students/${student.id}`;
  const graded = submission.state === 'graded';
  const { value, set, change, errors, ...draft } = useDraft({ excused: submission.state === 'excused', points: submission.points, rubric: work.rubric.map((_, index) => (graded ? (submission.rubricPoints[index] ?? null) : null)), feedback: submission.feedback });
  const rubric = work.rubric.length > 0;
  const seenAt = submission.submittedAt;
  const filled = value.rubric.every((points) => points !== null);
  const total = value.rubric.reduce<number>((sum, points) => sum + (points || 0), 0);
  const save = async () => {
    const points = value.excused ? null : rubric ? (filled ? total : Number.NaN) : (value.points ?? Number.NaN);
    const input: GradeInput = { excused: value.excused, points, rubric: rubric && !value.excused ? value.rubric.map((item) => item ?? Number.NaN) : [], feedback: value.feedback, seenAt };
    const ok = await draft.submit(gradeInputSchema, async (body) => { await api(path, { method: 'PUT', body }); await onSaved(t('gradeSaved')); }, input);
    if (!ok) focusFirstError();
  };
  const giveBack = async () => {
    const ok = await draft.submit(returnSchema, async (body) => { await api(`${path}/return`, { method: 'POST', body }); await onSaved(t('returnedDone')); }, { feedback: value.feedback, seenAt });
    if (!ok) focusFirstError();
  };
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <Check checked={value.excused} onChange={(event) => set({ excused: event.target.checked })}>{t('excuse')}</Check>
      {!value.excused && (rubric ? (
        <div className="grid gap-4">
          {work.rubric.map((row, index) => <div key={index} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-line pb-4"><div className="min-w-0 flex-1 basis-60"><p className="font-semibold break-words">{row.title}</p>{row.description && <p className="text-muted">{row.description}</p>}</div><NumberField className="w-36" label={t('outOf', { max: course.points(row.points) })} aria-label={`${row.title}, ${t('outOf', { max: course.points(row.points) })}`} value={value.rubric[index]!} error={errors[`rubric.${index}`]} onChange={(points) => change((current) => ({ ...current, rubric: current.rubric.map((item, position) => (position === index ? points : item)) }))} /></div>)}
          <p role="status" className="nums text-lg font-semibold">{t('points', { points: course.points(total), max: course.points(work.maxPoints) })}</p>
          {errors.points && filled && <Notice tone="bad">{errors.points}</Notice>}
        </div>
      ) : <NumberField className="w-40" label={t('outOf', { max: course.points(work.maxPoints) })} value={value.points} error={errors.points} onChange={(points) => set({ points })} />)}
      {submission.penalty > 0 && !value.excused && <p className="text-warn">{t('penalty', { percent: submission.penalty })}</p>}
      <TextField label={t('feedback')} hint={t('feedbackHint')} maxLength={5000} value={value.feedback} error={errors.feedback} onChange={(event) => set({ feedback: event.target.value })} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" loading={draft.busy} disabled={!draft.dirty}>{t('saveGrade')}</Button>{submission.submittedAt && submission.state !== 'returned' && <Button variant="secondary" disabled={draft.busy} onClick={() => void giveBack()}>{t('giveBack')}</Button>}</div>
    </form>
  );
}

export function SubmissionPage({ id, studentId }: { id: string; studentId: string }) {
  const { t } = useCourse();
  const { dateTime } = useLabels();
  const queries = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['submission', id, studentId], queryFn: () => api<TeacherSubmission>(`/teacher/assignments/${id}/students/${studentId}`), refetchOnWindowFocus: false, staleTime: 0 });
  const [refreshing, setRefreshing] = useState(false);
  return (
    <Loadable query={query}>
      {(data) => {
        const { work, student, submission, next } = data;
        const saved = async (text: string) => { await Promise.all([query.refetch(), ...[['work', id], ['works', work.group.id], ['journal', work.group.id], ['report', work.group.id], ['teacher']].map((queryKey) => queries.invalidateQueries({ queryKey }))]); setMessage(text); };
        return (
          <>
            <BackLink href={`/muellim/tapsiriq/${id}`}>{work.title}</BackLink>
            <PageHead title={student.name}><StateTag state={submission.state} late={submission.late} /></PageHead>
            {message && <div className="mb-6 grid justify-items-start gap-3"><Notice tone="good">{message}</Notice>{next && <Button asChild variant="secondary"><Link href={`/muellim/tapsiriq/${id}/sagird/${next}`}>{t('nextWork')}</Link></Button>}</div>}
            <Section title={t('answer')} text={submission.submittedAt ? t('submittedAt', { date: dateTime(submission.submittedAt) }) : undefined}>
              {!submission.submittedAt ? <p className="text-muted">{t(work.online ? 'noAnswer' : 'paperWork')}</p> : (
                <div className="grid gap-6">
                  {submission.text && <LongText className="text-lg">{submission.text}</LongText>}
                  {submission.url && <a href={submission.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center break-all underline">{submission.url}</a>}
                  {submission.files.map((file) => <NotesEditor key={file.id} file={file} readOnly={work.archived} />)}
                </div>
              )}
              <div className="mt-5"><Button variant="secondary" loading={refreshing} onClick={() => { setRefreshing(true); void query.refetch().finally(() => setRefreshing(false)); }}>{t('refresh')}</Button></div>
            </Section>
            <Section title={t('grade')}>{work.archived ? <p className="text-muted">{t('archived')}</p> : <GradeForm key={`${submission.submittedAt}-${submission.state}-${submission.points}`} data={data} onSaved={saved} />}</Section>
            <Section title={t('instructions')}><WorkInfo work={work} /></Section>
          </>
        );
      }}
    </Loadable>
  );
}
