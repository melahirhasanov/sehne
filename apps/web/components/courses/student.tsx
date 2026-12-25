'use client';

import { type ChildOverview, type GradeReport, joinSchema, type PersonRef, type StudentToday, type StudentWork, type StudentWorkRow, submissionInputSchema, type TopicRow } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { workHref } from '@/lib/use-quiz';
import { BackLink } from '../admin/form-parts';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Field, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { FilePicker, MarkedFiles } from './files';
import { GroupLinks, useGroup } from './group';
import { Agenda, LIST, LongText, ROW, StateTag, Works } from './parts';
import { Report } from './report';
import { WorkInfo } from './works';

/** Zəif mövzu varsa, ana səhifədə bir sətir: məşqə aparır. */
function WeakTopics() {
  const t = useTranslations('progress');
  const { data } = useQuery({ queryKey: ['topics'], queryFn: () => api<TopicRow[]>('/student/topics') });
  const weak = data?.filter((row) => row.weak).slice(0, 3) ?? [];
  if (!weak.length) return null;
  return <Section title={t('weakTitle')} text={t('weakText')}><ul className={LIST}>{weak.map((row) => <li key={row.topic} className="border-b border-line"><Link href="/sagird/nailiyyetler" className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 text-lg font-semibold hover:underline"><span className="min-w-0 break-words">{row.topic}</span><span className="nums">{row.percent}%</span></Link></li>)}</ul></Section>;
}

function JoinForm({ initial }: { initial: string }) {
  const { t } = useCourse();
  const router = useRouter();
  const queries = useQueryClient();
  const { value, set, errors, ...draft } = useDraft({ code: initial });
  const join = async () => {
    const ok = await draft.submit(joinSchema, async (body) => {
      const { id } = await api<{ id: string }>('/student/join', { method: 'POST', body });
      await queries.invalidateQueries({ queryKey: ['student'] });
      router.push(`/sagird/qrup/${id}`);
    });
    if (!ok) focusFirstError();
  };
  return (
    <form noValidate className="grid max-w-md gap-4" onSubmit={(event) => { event.preventDefault(); void join(); }}>
      <Field label={t('classCode')} hint={t('codeHint')} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} value={value.code} error={errors.code} onChange={(event) => set({ code: event.target.value })} />
      {draft.failure && !errors.code && <Notice tone="bad">{draft.failure}</Notice>}
      <Button type="submit" variant="secondary" className="justify-self-start" loading={draft.busy}>{t('join')}</Button>
    </form>
  );
}

export function StudentHome({ code }: { code: string }) {
  const { day } = useDates();
  const course = useCourse();
  const { t } = course;
  const me = useCurrentUser();
  const today = useQuery({ queryKey: ['student'], queryFn: () => api<StudentToday>('/student') });
  return (
    <>
      <PageHead title={t('hello', { name: me.name })} />
      <Loadable query={today}>
        {(data) => {
          const join = <Section title={t('joinTitle')} text={t('joinText')}><JoinForm initial={code} /></Section>;
          if (!data.groups.length) return <><div className="mb-8"><Empty title={t('studentEmpty')} text={t('studentEmptyText')} /></div>{join}</>;
          return (
            <>
              {code && join}
              <Section title={t('toDo')}>{data.works.length ? <Works link showGroup works={data.works} /> : <p className="text-muted">{t('nothingToDo')}</p>}</Section>
              <Section title={t('week')}><div className="grid gap-5"><Agenda lessons={data.lessons} href={(lesson) => `/sagird/ders/${lesson.id}`} /><Button asChild variant="secondary" className="justify-self-start"><Link href="/sagird/qeyd">{t('scanTitle')}</Link></Button></div></Section>
              <WeakTopics />
              {data.missed.length > 0 && <Section title={t('missed')} text={t('missedText')}><ul className={LIST}>{data.missed.map((lesson) => <li key={lesson.id} className="border-b border-line"><Link href={`/sagird/ders/${lesson.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{lesson.topic || t('noTopic')}</span><span className="text-muted">{lesson.group.name}, {day(lesson.startsAt)}</span></span><span className="nums">{[lesson.recordings && t('hasRecording'), lesson.materials && t('materialCount', { count: lesson.materials })].filter(Boolean).join(', ')}</span></Link></li>)}</ul></Section>}
              {data.grades.length > 0 && <Section title={t('newGrades')}><ul className={LIST}>{data.grades.map((item) => <li key={item.id} className="border-b border-line"><Link href={workHref('sagird', item)} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{item.title}</span><span className="text-muted">{item.group.name}</span></span><span className="nums text-lg font-semibold">{course.score(item.percent, item.scale)}</span></Link></li>)}</ul></Section>}
              <Section title={t('groups')}><GroupLinks area="sagird" groups={data.groups.map((group) => ({ ...group, note: group.average === null ? t('noAverage') : t('averageOf', { score: course.score(group.average, group.scale) }) }))} /></Section>
              {!code && join}
            </>
          );
        }}
      </Loadable>
    </>
  );
}

export function StudentWorks() {
  const { t } = useCourse();
  const group = useGroup();
  const query = useQuery({ queryKey: ['my-works', group.id], queryFn: () => api<StudentWorkRow[]>(`/student/groups/${group.id}/assignments`) });
  return <Loadable query={query}>{(rows) => rows.length ? <Works link works={rows} scale={group.scale} /> : <Empty title={t('noWorks')} text={t('noWorksStudent')} />}</Loadable>;
}
export function StudentGrades() {
  const group = useGroup();
  const query = useQuery({ queryKey: ['my-grades', group.id], queryFn: () => api<GradeReport>(`/student/groups/${group.id}/grades`) });
  return <Loadable query={query}>{(data) => <Report data={data} />}</Loadable>;
}

function AnswerForm({ work, onSent }: { work: StudentWork; onSent: () => Promise<unknown> }) {
  const { t } = useCourse();
  const { submission } = work;
  const { value, set, change, errors, ...draft } = useDraft({ text: submission.text, url: submission.url, files: submission.files.map(({ id, name, size, kind }) => ({ id, name, size, kind })) });
  const send = async () => {
    const ok = await draft.submit(submissionInputSchema, async (body) => { await api(`/student/assignments/${work.id}/submission`, { method: 'PUT', body }); await onSent(); }, { text: value.text, url: value.url, fileIds: value.files.map((file) => file.id) });
    if (!ok) focusFirstError();
  };
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <TextField label={t('answer')} rows={8} maxLength={20_000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
      <FilePicker files={value.files} error={errors.fileIds} onChange={(next) => change((current) => ({ ...current, files: next(current.files) }))} />
      <Field label={t('answerLink')} type="url" inputMode="url" hint={t('answerLinkHint')} value={value.url} error={errors.url} onChange={(event) => set({ url: event.target.value })} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button type="submit" className="justify-self-start" loading={draft.busy} disabled={Boolean(submission.submittedAt) && !draft.dirty && submission.state !== 'returned'}>{submission.submittedAt ? t('sendAgain') : t('sendWork')}</Button>
    </form>
  );
}

function Answer({ work }: { work: StudentWork }) {
  const { t } = useCourse();
  const { submission } = work;
  return (
    <div className="grid gap-6">
      {submission.text && <LongText className="text-lg">{submission.text}</LongText>}
      {submission.url && <a href={submission.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center break-all underline">{submission.url}</a>}
      <MarkedFiles files={submission.files} />
      {!submission.submittedAt && <p className="text-muted">{t(work.online ? 'closedWork' : 'paperWork')}</p>}
    </div>
  );
}

export function StudentWorkPage({ id }: { id: string }) {
  const course = useCourse();
  const { t } = course;
  const { dateTime } = useLabels();
  const queries = useQueryClient();
  const [sent, setSent] = useState(false);
  const query = useQuery({ queryKey: ['my-work', id], queryFn: () => api<StudentWork>(`/student/assignments/${id}`), refetchOnWindowFocus: false });
  const onSent = async () => { await Promise.all([query.refetch(), queries.invalidateQueries({ queryKey: ['my-works'] }), queries.invalidateQueries({ queryKey: ['student'] })]); setSent(true); };
  return (
    <Loadable query={query}>
      {(work) => {
        const { submission } = work;
        const checked = ['graded', 'returned', 'excused'].includes(submission.state);
        const marked = submission.files.some((file) => file.notes.length);
        return (
          <>
            <BackLink href={`/sagird/qrup/${work.group.id}/tapsiriqlar`}>{t('toGroup', { name: work.group.name })}</BackLink>
            <PageHead title={work.title} text={`${course.category(work.category)}. ${t(work.online ? 'due' : 'held', { date: dateTime(work.dueAt) })}. ${t('pointCount', { points: course.points(work.maxPoints) })}`}><StateTag state={submission.state} late={submission.late} /></PageHead>
            {sent && submission.state === 'pending' && <Notice tone="good" className="mb-6">{t('sentText')}</Notice>}
            {checked && (
              <Section title={t(submission.state === 'returned' ? 'toFix' : 'grade')}>
                <div className="grid gap-5">
                  {submission.percent !== null && <p><span className="display nums text-6xl">{course.score(submission.percent, work.scale)}</span>{submission.points !== null && <span className="nums mt-2 block text-muted">{t('points', { points: course.points(submission.points), max: course.points(work.maxPoints) })}{submission.penalty > 0 && `. ${t('penalty', { percent: submission.penalty })}`}</span>}</p>}
                  {submission.state === 'excused' && <p className="text-lg">{t('excusedText')}</p>}
                  {submission.rubricPoints.length > 0 && <ul className={LIST}>{work.rubric.map((row, index) => <li key={index} className={ROW}><span>{row.title}</span><span className="nums">{t('points', { points: course.points(submission.rubricPoints[index] ?? 0), max: course.points(row.points) })}</span></li>)}</ul>}
                  {submission.feedback && <div><h3 className="mb-2 text-xl">{t('feedback')}</h3><LongText className="text-lg">{submission.feedback}</LongText></div>}
                  {submission.state === 'returned' && marked && <MarkedFiles files={submission.files} />}
                </div>
              </Section>
            )}
            <Section title={t('instructions')} text={work.online && work.canSubmit ? t(`late_text.${work.latePolicy}`, { percent: work.latePenalty }) : undefined}><WorkInfo work={work} /></Section>
            <Section title={t('myAnswer')} text={submission.submittedAt ? t('submittedAt', { date: dateTime(submission.submittedAt) }) : undefined}>{work.canSubmit ? <AnswerForm key={`${submission.submittedAt}-${submission.state}`} work={work} onSent={onSent} /> : <Answer work={work} />}</Section>
          </>
        );
      }}
    </Loadable>
  );
}

// Valideyn

export function ParentHome() {
  const { t } = useCourse();
  const me = useCurrentUser();
  const children = useQuery({ queryKey: ['children'], queryFn: () => api<PersonRef[]>('/parent/children') });
  return <><PageHead title={t('hello', { name: me.name })} /><Loadable query={children}>{(rows) => rows.length ? <Section title={t('children')}><ul className={LIST}>{rows.map((child) => <li key={child.id} className="border-b border-line"><Link href={`/valideyn/ovlad/${child.id}`} className="flex min-h-14 items-center text-lg font-semibold hover:underline">{child.name}</Link></li>)}</ul></Section> : <Empty title={t('parentEmpty')} text={t('parentEmptyText')} />}</Loadable></>;
}

function Consent({ child, reload }: { child: ChildOverview; reload: () => Promise<unknown> }) {
  const { t } = useCourse();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = async (allowed: boolean) => {
    setBusy(true);
    setError(null);
    await api(`/parent/children/${child.id}/consent`, { method: 'PUT', body: { allowed } }).then(reload, (reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return (
    <fieldset disabled={busy} className="grid gap-3">
      <legend className="mb-3 font-medium">{t(child.consent === null ? 'consentNone' : child.consent ? 'consentYes' : 'consentNo')}</legend>
      <div className="flex flex-wrap gap-3"><Button variant={child.consent === true ? 'primary' : 'secondary'} aria-pressed={child.consent === true} onClick={() => void set(true)}>{t('allowRecording')}</Button><Button variant={child.consent === false ? 'primary' : 'secondary'} aria-pressed={child.consent === false} onClick={() => void set(false)}>{t('denyRecording')}</Button></div>
      {error && <Notice tone="bad">{error}</Notice>}
    </fieldset>
  );
}

export function ChildPage({ id }: { id: string }) {
  const course = useCourse();
  const { t } = course;
  const query = useQuery({ queryKey: ['child', id], queryFn: () => api<ChildOverview>(`/parent/children/${id}`) });
  return (
    <>
      <BackLink href="/valideyn">{t('children')}</BackLink>
      <Loadable query={query}>
        {(child) => (
          <>
            <PageHead title={child.name} />
            {!child.groups.length ? <Empty title={t('childEmpty')} text={t('childEmptyText')} /> : (
              <>
                <Section title={t('gradesAndAttendance')}><ul className={LIST}>{child.groups.map((group) => <li key={group.id} className="border-b border-line"><Link href={`/valideyn/ovlad/${id}/qrup/${group.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{group.name}</span><span className="text-muted">{group.course}{group.archived && `, ${t('inArchive')}`}</span></span><span className="text-right"><span className="nums block text-lg font-semibold">{course.score(group.average, group.scale)}</span><span className="text-muted">{t('childNote', { absent: group.absent, missing: group.missing })}</span></span></Link></li>)}</ul></Section>
                <Section title={t('consent')} text={t('consentText')}><Consent child={child} reload={query.refetch} /></Section>
                <Section title={t('toDo')}>{child.works.length ? <Works showGroup works={child.works} /> : <p className="text-muted">{t('childNothing')}</p>}</Section>
                <Section title={t('week')}><Agenda lessons={child.lessons.map((lesson) => ({ ...lesson, link: '', live: false }))} /></Section>
              </>
            )}
          </>
        )}
      </Loadable>
    </>
  );
}

export function ChildReport({ id, groupId }: { id: string; groupId: string }) {
  const query = useQuery({ queryKey: ['child-report', id, groupId], queryFn: () => api<GradeReport>(`/parent/children/${id}/groups/${groupId}`) });
  return <Loadable query={query}>{(data) => <><BackLink href={`/valideyn/ovlad/${id}`}>{data.student.name}</BackLink><PageHead title={data.group.name} text={data.group.course} /><Report data={data} /></>}</Loadable>;
}
