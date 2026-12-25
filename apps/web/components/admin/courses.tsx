'use client';

import { type AdminGroup, type CourseDetail, type CourseInput, courseInputSchema, type CoursePerson, type CourseRow, DEFAULT_POLICY, type GradeReport, type GroupInput, groupInputSchema, type Journal, type PersonRef, type ScheduleRuleInput, showScore } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { JournalTable } from '../courses/journal';
import { LIST } from '../courses/parts';
import { PolicyFields } from '../courses/policy-fields';
import { Report } from '../courses/report';
import { StudentTable } from '../courses/teacher';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Modal } from '../ui/confirm';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty, Table } from '../ui/table';
import { BackLink, Rows, SaveBar } from './form-parts';

function CreateCourse() {
  const t = useTranslations('adminCourses');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { value, set, errors, ...draft } = useDraft({ name: '', description: '' });
  const create = () => draft.submit(courseInputSchema, async (body) => { const { id } = await api<{ id: string }>('/admin/courses', { method: 'POST', body }); router.push(`/admin/kurslar/${id}`); });
  return (
    <Modal trigger={<Button>{t('create')}</Button>} title={t('create')} text={t('createText')} open={open} onOpenChange={setOpen}>
      <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <Field label={t('name')} maxLength={120} value={value.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
        <TextField label={t('description')} maxLength={2000} value={value.description} error={errors.description} onChange={(event) => set({ description: event.target.value })} />
        {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
        <Button type="submit" loading={draft.busy}>{t('create')}</Button>
      </form>
    </Modal>
  );
}

export function Courses() {
  const t = useTranslations('adminCourses');
  const [{ q, archived }, setQuery] = useState({ q: '', archived: false });
  const courses = useQuery({ queryKey: ['courses', q, archived], queryFn: () => api<CourseRow[]>(`/admin/courses?${new URLSearchParams({ q, archived: String(archived) })}`), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title={t('list')}><CreateCourse /></PageHead>
      <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3"><Field className="w-full max-w-md" label={t('search')} type="search" value={q} onChange={(event) => setQuery({ q: event.target.value, archived })} /><Check checked={archived} onChange={(event) => setQuery({ q, archived: event.target.checked })}>{t('showArchive')}</Check></div>
      <Loadable query={courses}>
        {(rows) => !rows.length ? <Empty title={q || archived ? t('notFound') : t('empty')} text={q || archived ? t('notFoundText') : t('emptyText')} /> : (
          <Table label={t('list')} head={[t('name'), t('groups'), t('students')]} className="min-w-[30rem]">{rows.map((row) => <tr key={row.id} className="border-b border-line"><th scope="row" className="pr-4"><Link href={`/admin/kurslar/${row.id}`} className="inline-flex min-h-12 items-center font-semibold hover:underline">{row.name}</Link></th><td className="pr-4">{row.groups}</td><td>{row.students}</td></tr>)}</Table>
        )}
      </Loadable>
    </>
  );
}

function CourseEditor({ data, reload }: { data: CourseDetail; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCourses');
  const { day } = useDates();
  const queries = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const { value, set, errors, ...draft } = useDraft<CourseInput>({ name: data.name, description: data.description, archived: data.archived });
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(courseInputSchema, async (body) => { await api(`/admin/courses/${data.id}`, { method: 'PUT', body }); await Promise.all([reload(), queries.invalidateQueries({ queryKey: ['courses'] }), queries.invalidateQueries({ queryKey: ['admin-group'] })]); setDone(t('saved')); });
    if (!ok) focusFirstError();
  };
  return (
    <>
      <PageHead title={data.name} text={data.average === null ? undefined : t('courseAverage', { score: showScore(data.average, 'HUNDRED') })}><Button asChild variant="secondary"><Link href={`/admin/kurslar/${data.id}/sehife`}>{t('sitePage')}</Link></Button></PageHead>
      <Section title={t('groups')}>
        <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-5">
          {data.list.length ? (
            <div className="w-full"><Table label={t('groups')} head={[t('name'), t('teachers'), t('students'), t('dates'), t('average')]} className="min-w-[46rem]">
              {data.list.map((group) => <tr key={group.id} className="border-b border-line"><th scope="row" className="pr-4"><Link href={`/admin/kurslar/${data.id}/qrup/${group.id}`} className="inline-flex min-h-12 items-center font-semibold hover:underline">{group.name}</Link>{group.archived && <span className="font-normal text-muted">, {t('inArchive')}</span>}</th><td className="pr-4">{group.teachers.join(', ') || <span className="text-warn">{t('noTeacher')}</span>}</td><td className="pr-4">{group.students}</td><td className="pr-4 whitespace-nowrap">{day(group.startsOn)} – {day(group.endsOn)}</td><td>{group.average === null ? <span className="text-muted">–</span> : showScore(group.average, 'HUNDRED')}</td></tr>)}
            </Table></div>
          ) : <p className="text-muted">{t('noGroups')}</p>}
          {!data.archived && <Button asChild variant="secondary"><Link href={`/admin/kurslar/${data.id}/qrup/yeni`}>{t('createGroup')}</Link></Button>}
        </div>
      </Section>
      <Section title={t('about')}>
        <div className="grid gap-5">
          <Field label={t('name')} maxLength={120} value={value.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
          <TextField label={t('description')} maxLength={2000} value={value.description} error={errors.description} onChange={(event) => set({ description: event.target.value })} />
          <div><Check checked={value.archived} onChange={(event) => set({ archived: event.target.checked })}>{t('archiveCourse')}</Check><p className="text-muted">{t('archiveCourseText')}</p></div>
        </div>
      </Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function CoursePage({ id }: { id: string }) {
  const t = useTranslations('adminCourses');
  const query = useQuery({ queryKey: ['course', id], queryFn: () => api<CourseDetail>(`/admin/courses/${id}`), refetchOnWindowFocus: false, staleTime: 0 });
  return <><BackLink href="/admin/kurslar">{t('list')}</BackLink><Loadable query={query}>{(data) => <CourseEditor key={data.id} data={data} reload={query.refetch} />}</Loadable></>;
}

/** Müəllim və ya şagird axtarıb əlavə edir. */
function PersonSearch({ role, label, taken, onPick }: { role: 'TEACHER' | 'STUDENT'; label: string; taken: string[]; onPick: (person: CoursePerson) => Promise<unknown> | void }) {
  const t = useTranslations('adminCourses');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const people = useQuery({ queryKey: ['course-people', role, q], queryFn: () => api<CoursePerson[]>(`/admin/course-people?${new URLSearchParams({ role, q })}`), enabled: q.trim().length > 1, placeholderData: keepPreviousData });
  const pick = async (person: CoursePerson) => {
    setBusy(person.id);
    setError(null);
    try { await onPick(person); setQ(''); } catch (reason) { setError(messageOf(reason)); } finally { setBusy(null); }
  };
  const rows = q.trim().length > 1 ? people.data?.filter((person) => !taken.includes(person.id)) : undefined;
  return (
    <div className="grid max-w-xl gap-3">
      <Field label={label} type="search" autoComplete="off" hint={t('searchHint')} value={q} onChange={(event) => setQ(event.target.value)} />
      {(error ?? (people.isError ? messageOf(people.error) : null)) && <Notice tone="bad">{error ?? messageOf(people.error)}</Notice>}
      <p role="status" className="sr-only">{rows ? t('foundPeople', { count: rows.length }) : ''}</p>
      {rows && (rows.length ? <ul className={LIST}>{rows.map((person) => <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2"><span className="min-w-0"><span className="block font-semibold">{person.name}</span><span className="break-all text-muted">{person.email}</span></span><Button variant="secondary" loading={busy === person.id} aria-label={t('addNamed', { name: person.name })} onClick={() => void pick(person)}>{t('add')}</Button></li>)}</ul> : <p className="text-muted">{t(role === 'TEACHER' ? 'noTeacherFound' : 'noStudentFound')}</p>)}
    </div>
  );
}

const EMPTY_GROUP: AdminGroup = { id: '', name: '', course: { id: '', name: '' }, startsOn: '', endsOn: '', archived: false, teachers: [], teacherIds: [], schedule: [], policy: DEFAULT_POLICY, students: [], kept: 0 };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function GroupEditor({ courseId, data, reload }: { courseId: string; data: AdminGroup; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCourses');
  const weekdays = useTranslations('weekdays');
  const me = useCurrentUser();
  const router = useRouter();
  const queries = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const { value, set, change, errors, ...draft } = useDraft<Omit<GroupInput, 'teacherIds'> & { teachers: PersonRef[] }>({ name: data.name, startsOn: data.startsOn, endsOn: data.endsOn, archived: data.archived, teachers: data.teachers, schedule: data.schedule, policy: data.policy });
  const save = async () => {
    setDone(null);
    const { teachers, ...rest } = value;
    const ok = await draft.submit(groupInputSchema, async (body) => {
      if (!data.id) {
        const { id } = await api<{ id: string }>(`/admin/courses/${courseId}/groups`, { method: 'POST', body });
        await queries.invalidateQueries({ queryKey: ['course', courseId] });
        return router.replace(`/admin/kurslar/${courseId}/qrup/${id}`);
      }
      const { kept } = await api<{ kept: number }>(`/admin/groups/${data.id}`, { method: 'PUT', body });
      await Promise.all([reload(), queries.invalidateQueries({ queryKey: ['course', courseId] })]);
      setDone(kept ? t('savedKept', { count: kept }) : t('saved'));
    }, { ...rest, teacherIds: teachers.map((item) => item.id) });
    if (!ok) focusFirstError();
  };
  const refresh = () => Promise.all([reload(), queries.invalidateQueries({ queryKey: ['course', courseId] })]);
  return (
    <>
      <PageHead title={data.name || t('createGroup')} text={data.course.name || undefined}>{data.id && <div className="flex flex-wrap gap-3">{([['journal.read', 'jurnal', 'journal'], ['finance.manage', 'haqq', 'fee'], ['certificate.manage', 'sertifikatlar', 'certificates']] as const).filter(([permission]) => me.permissions.includes(permission)).map(([, path, label]) => <Button key={path} asChild variant="secondary"><Link href={`/admin/kurslar/${courseId}/qrup/${data.id}/${path}`}>{t(label)}</Link></Button>)}</div>}</PageHead>
      <Section title={t('about')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field className="sm:col-span-2" label={t('groupName')} maxLength={120} hint={t('groupNameHint')} value={value.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
          <Field label={t('startsOn')} type="date" value={value.startsOn} error={errors.startsOn} onChange={(event) => set({ startsOn: event.target.value })} />
          <Field label={t('endsOn')} type="date" value={value.endsOn} error={errors.endsOn} onChange={(event) => set({ endsOn: event.target.value })} />
          {data.id && <div className="sm:col-span-2"><Check checked={value.archived} onChange={(event) => set({ archived: event.target.checked })}>{t('archiveGroup')}</Check><p className="text-muted">{t('archiveGroupText')}</p></div>}
        </div>
      </Section>
      <Section title={t('teachers')}>
        <div className="grid gap-5">
          {value.teachers.length ? <ul className={LIST}>{value.teachers.map((person) => <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2 font-semibold">{person.name}<Button variant="quiet" aria-label={t('removeNamed', { name: person.name })} onClick={() => set({ teachers: value.teachers.filter((item) => item.id !== person.id) })}>{t('remove')}</Button></li>)}</ul> : <p className="text-muted">{t('noTeachers')}</p>}
          {errors.teacherIds && <Notice tone="bad">{errors.teacherIds}</Notice>}
          <PersonSearch role="TEACHER" label={t('findTeacher')} taken={value.teachers.map((item) => item.id)} onPick={({ id, name }) => change((current) => ({ ...current, teachers: [...current.teachers, { id, name }] }))} />
        </div>
      </Section>
      <Section title={t('schedule')} text={t('scheduleText')}>
        <Rows<ScheduleRuleInput> items={value.schedule} onChange={(schedule) => set({ schedule })} empty={t('noSchedule')} add={t('addDay')} name={(rule) => `${weekdays(DAYS[rule.weekday - 1]!)} ${rule.start}`} create={() => ({ weekday: 1, start: '18:00', end: '19:30', place: '', link: '' })}>
          {(rule, update, index) => (
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField label={t('weekday')} value={rule.weekday} onChange={(event) => update({ weekday: Number(event.target.value) })}>{DAYS.map((name, position) => <option key={name} value={position + 1}>{weekdays(name)}</option>)}</SelectField>
              <Field label={t('start')} type="time" value={rule.start} error={errors[`schedule.${index}.start`]} onChange={(event) => update({ start: event.target.value })} />
              <Field label={t('end')} type="time" value={rule.end} error={errors[`schedule.${index}.end`]} onChange={(event) => update({ end: event.target.value })} />
              <Field label={t('place')} maxLength={120} value={rule.place} error={errors[`schedule.${index}.place`]} onChange={(event) => update({ place: event.target.value })} />
              <Field className="sm:col-span-2" label={t('link')} type="url" inputMode="url" hint={t('linkHint')} value={rule.link} error={errors[`schedule.${index}.link`]} onChange={(event) => update({ link: event.target.value })} />
            </div>
          )}
        </Rows>
      </Section>
      <Section title={t('policy')} text={t('policyText')}><PolicyFields prefix="policy." value={value.policy} onChange={(policy) => set({ policy })} errors={errors} /></Section>
      {data.id && (
        <Section title={t('students')} text={t('studentsText')}>
          <div className="grid gap-6">
            <StudentTable students={data.students} href={me.permissions.includes('journal.read') ? (id) => `/admin/kurslar/${courseId}/qrup/${data.id}/sagird/${id}` : undefined} remove={data.archived ? undefined : async (id) => { await api(`/admin/groups/${data.id}/students/${id}`, { method: 'DELETE' }); await refresh(); }} />
            {!data.archived && <PersonSearch role="STUDENT" label={t('findStudent')} taken={data.students.map((item) => item.id)} onPick={async ({ id }) => { await api(`/admin/groups/${data.id}/students`, { method: 'POST', body: { studentIds: [id] } }); await refresh(); }} />}
          </div>
        </Section>
      )}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}

const useAdminGroup = (id: string) => useQuery({ queryKey: ['admin-group', id], queryFn: () => api<AdminGroup>(`/admin/groups/${id}`), enabled: id !== 'yeni', refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
export function GroupPage({ courseId, id }: { courseId: string; id: string }) {
  const t = useTranslations('adminCourses');
  const query = useAdminGroup(id);
  return <><BackLink href={`/admin/kurslar/${courseId}`}>{t('toCourse')}</BackLink>{id === 'yeni' ? <GroupEditor courseId={courseId} data={EMPTY_GROUP} reload={async () => {}} /> : <Loadable query={query}>{(data) => <GroupEditor key={data.id} courseId={courseId} data={data} reload={query.refetch} />}</Loadable>}</>;
}

export function AdminJournal({ courseId, id }: { courseId: string; id: string }) {
  const t = useTranslations('adminCourses');
  const base = `/admin/kurslar/${courseId}/qrup/${id}`;
  const query = useQuery({ queryKey: ['admin-journal', id], queryFn: () => api<Journal>(`/admin/groups/${id}/journal`) });
  return <><BackLink href={base}>{t('toGroup')}</BackLink><Loadable query={query}>{(data) => <><PageHead title={t('journalOf', { name: data.group.name })} text={t('journalText')} /><JournalTable data={data} studentHref={(student) => `${base}/sagird/${student}`} /></>}</Loadable></>;
}
export function AdminReport({ courseId, id, studentId }: { courseId: string; id: string; studentId: string }) {
  const t = useTranslations('adminCourses');
  const query = useQuery({ queryKey: ['admin-report', id, studentId], queryFn: () => api<GradeReport>(`/admin/groups/${id}/students/${studentId}/grades`) });
  return <><BackLink href={`/admin/kurslar/${courseId}/qrup/${id}/jurnal`}>{t('toJournal')}</BackLink><Loadable query={query}>{(data) => <><PageHead title={data.student.name} text={`${data.group.course}, ${data.group.name}`} /><Report data={data} /></>}</Loadable></>;
}
