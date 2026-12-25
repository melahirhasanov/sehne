'use client';

import { type CourseFileRef, type GradePolicy, type GradeReport, type GroupStudent, type Journal, type LessonInput, lessonInputSchema, materialInputSchema, type MaterialRow, policySchema, type TeacherLesson, type TeacherToday } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, download } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { workHref } from '@/lib/use-quiz';
import { BackLink, SaveBar } from '../admin/form-parts';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty, Table } from '../ui/table';
import { FilePicker } from './files';
import { GroupLinks, LessonList, MaterialView, useGroup, useLessons, useMaterials } from './group';
import { Attendance } from './attendance';
import { JournalTable } from './journal';
import { Agenda, LIST } from './parts';
import { PolicyFields } from './policy-fields';
import { Recordings } from './recordings';
import { Report } from './report';

export function TeacherHome() {
  const course = useCourse();
  const { t } = course;
  const me = useCurrentUser();
  const today = useQuery({ queryKey: ['teacher'], queryFn: () => api<TeacherToday>('/teacher') });
  const row = 'flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline';
  return (
    <>
      <PageHead title={t('hello', { name: me.name })} />
      <Loadable query={today}>
        {(data) => !data.groups.length ? <Empty title={t('teacherEmpty')} text={t('teacherEmptyText')} /> : (
          <>
            <Section title={t('week')}><Agenda lessons={data.lessons} href={(lesson) => `/muellim/ders/${lesson.id}`} /></Section>
            <Section title={t('toCheck')}>{data.toCheck.length ? <ul className={LIST}>{data.toCheck.map((work) => <li key={work.id} className="border-b border-line"><Link href={workHref('muellim', work)} className={row}><span className="min-w-0"><span className="block text-lg font-semibold break-words">{work.title}</span><span className="text-muted">{work.group.name}</span></span><span className="nums font-medium">{t('pendingCount', { count: work.pending })}</span></Link></li>)}</ul> : <p className="text-muted">{t('allChecked')}</p>}</Section>
            {data.attention.length > 0 && <Section title={t('attention')} text={t('attentionText')}><ul className={LIST}>{data.attention.map((item) => <li key={`${item.group.id}${item.student.id}`} className="border-b border-line"><Link href={`/muellim/qrup/${item.group.id}/sagird/${item.student.id}`} className={row}><span><span className="block text-lg font-semibold">{item.student.name}</span><span className="text-muted">{item.group.name}</span></span><span>{item.reasons.map(course.reason).join(', ')}</span></Link></li>)}</ul></Section>}
            <Section title={t('groups')}><GroupLinks area="muellim" groups={data.groups.map((group) => ({ ...group, note: t('studentCount', { count: group.students }) }))} /></Section>
          </>
        )}
      </Loadable>
    </>
  );
}

// Dərslər

type LessonDraft = Omit<LessonInput, 'startsAt' | 'endsAt'> & { startsAt: string | null; endsAt: string | null };
const EMPTY_LESSON: LessonDraft = { startsAt: null, endsAt: null, topic: '', note: '', place: '', link: '', cancelled: false };

function LessonForm({ initial, submit, onSave, onClose, canCancel }: { initial: LessonDraft; submit: string; onSave: (body: LessonInput) => Promise<unknown>; onClose?: () => void; canCancel?: boolean }) {
  const { t } = useCourse();
  const { value, set, errors, ...draft } = useDraft(initial);
  const save = async () => { if (!(await draft.submit(lessonInputSchema, onSave))) focusFirstError(); };
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('startsAt')} type="datetime-local" value={toBakuInput(value.startsAt)} error={errors.startsAt} onChange={(event) => { const startsAt = fromBakuInput(event.target.value); set({ startsAt, ...(startsAt && !value.endsAt && { endsAt: new Date(Date.parse(startsAt) + 5_400_000).toISOString() }) }); }} />
        <Field label={t('endsAt')} type="datetime-local" value={toBakuInput(value.endsAt)} error={errors.endsAt} onChange={(event) => set({ endsAt: fromBakuInput(event.target.value) })} />
        <Field label={t('topic')} maxLength={200} value={value.topic} error={errors.topic} onChange={(event) => set({ topic: event.target.value })} />
        <Field label={t('place')} maxLength={120} value={value.place} error={errors.place} onChange={(event) => set({ place: event.target.value })} />
      </div>
      <Field label={t('link')} type="url" inputMode="url" hint={t('linkHint')} value={value.link} error={errors.link} onChange={(event) => set({ link: event.target.value })} />
      <TextField label={t('lessonNote')} maxLength={4000} hint={t('lessonNoteHint')} value={value.note} error={errors.note} onChange={(event) => set({ note: event.target.value })} />
      {canCancel && <Check checked={value.cancelled} onChange={(event) => set({ cancelled: event.target.checked })}>{t('cancelLesson')}</Check>}
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" loading={draft.busy} disabled={!draft.dirty}>{submit}</Button>{onClose && <Button variant="quiet" onClick={onClose}>{t('close')}</Button>}</div>
    </form>
  );
}

export function TeacherLessons() {
  const { t } = useCourse();
  const group = useGroup();
  const lessons = useLessons(group.id);
  const [adding, setAdding] = useState(false);
  const add = async (body: LessonInput) => { await api(`/teacher/groups/${group.id}/lessons`, { method: 'POST', body }); await lessons.refetch(); setAdding(false); };
  return (
    <div className="grid gap-8">
      {!group.archived && (adding ? <div className="border border-line p-5 sm:p-8"><h2 className="mb-5 text-2xl">{t('newLesson')}</h2><LessonForm initial={EMPTY_LESSON} submit={t('addLesson')} onSave={add} onClose={() => setAdding(false)} /></div> : <Button className="justify-self-start" onClick={() => setAdding(true)}>{t('newLesson')}</Button>)}
      <Loadable query={lessons}>{(rows) => <LessonList rows={rows} />}</Loadable>
    </div>
  );
}

function LessonView({ data, reload }: { data: TeacherLesson; reload: () => Promise<unknown> }) {
  const { t } = useCourse();
  const { range, weekday } = useDates();
  const queries = useQueryClient();
  const [saved, setSaved] = useState(false);
  const save = async (body: LessonInput) => {
    await api(`/teacher/lessons/${data.id}`, { method: 'PUT', body });
    await Promise.all([reload(), queries.invalidateQueries({ queryKey: ['lessons', data.group.id] }), queries.invalidateQueries({ queryKey: ['teacher'] })]);
    setSaved(true);
  };
  const { startsAt, endsAt, topic, note, place, link, cancelled } = data;
  return (
    <>
      <PageHead title={data.topic || t('noTopic')} text={`${weekday(startsAt)}, ${range(startsAt, endsAt)}`} />
      {!data.archived && !cancelled && data.phase !== 'over' && (
        <Section title={t('runLesson')} text={data.phase === 'off' ? undefined : t(`teacherPhase.${data.phase}`)}>
          <div className="flex flex-wrap items-center gap-3">
            {data.phase === 'off' ? <p className="w-full max-w-[60ch] text-muted">{t('videoOff')}</p> : data.phase !== 'early' && <Button asChild><Link href={`/otaq/${data.id}`}>{t(data.phase === 'open' ? 'returnRoom' : 'openRoom')}</Link></Button>}
            <Button asChild variant="secondary"><Link href={`/muellim/ders/${data.id}/qr`}>{t('showQr')}</Link></Button>
          </div>
        </Section>
      )}
      <Section title={t('categories.ATTENDANCE')}><Attendance key={String(cancelled)} data={data} reload={reload} /></Section>
      <Section title={t('lessonInfo')} text={t('lessonInfoText')}>
        {data.archived ? <p className="text-muted">{t('archived')}</p> : <div className="grid gap-4"><LessonForm canCancel initial={{ startsAt, endsAt, topic, note, place, link, cancelled }} submit={t('save')} onSave={save} />{saved && <Notice tone="good">{t('lessonSaved')}</Notice>}</div>}
      </Section>
      {data.recordings.length > 0 && <Section title={t('recordings')} text={t('recordingsText')}><Recordings rows={data.recordings} onRemoved={data.archived ? undefined : reload} /></Section>}
      <Section title={t('tabs.materials')}>
        <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-5">
          {data.materials.length ? <ul className={`w-full ${LIST}`}>{data.materials.map((item) => <MaterialView key={item.id} item={item} />)}</ul> : <p className="text-muted">{t('noLessonMaterials')}</p>}
          {!data.archived && <Button asChild variant="secondary"><Link href={`/muellim/qrup/${data.group.id}/materiallar?ders=${data.id}`}>{t('newMaterial')}</Link></Button>}
        </div>
      </Section>
    </>
  );
}
export function LessonPage({ id }: { id: string }) {
  const { t } = useCourse();
  const query = useQuery({ queryKey: ['lesson', id], queryFn: () => api<TeacherLesson>(`/teacher/lessons/${id}`), refetchOnWindowFocus: false });
  return <Loadable query={query}>{(data) => <><BackLink href={`/muellim/qrup/${data.group.id}/dersler`}>{t('toGroup', { name: data.group.name })}</BackLink><LessonView data={data} reload={query.refetch} /></>}</Loadable>;
}

// Materiallar

function MaterialForm({ item, lessonId, onDone, onClose }: { item: MaterialRow | null; lessonId?: string; onDone: () => Promise<unknown>; onClose: () => void }) {
  const { t } = useCourse();
  const { dateTime } = useLabels();
  const group = useGroup();
  const lessons = useLessons(group.id);
  const { value, set, change, errors, ...draft } = useDraft({ title: item?.title ?? '', text: item?.text ?? '', url: item?.url ?? '', lessonId: item ? (item.lesson?.id ?? null) : (lessonId ?? null), files: item?.files ?? ([] as CourseFileRef[]) });
  const save = async () => {
    const body = { title: value.title, text: value.text, url: value.url, lessonId: value.lessonId, fileIds: value.files.map((file) => file.id) };
    const ok = await draft.submit(materialInputSchema, async (data) => {
      await api(item ? `/teacher/materials/${item.id}` : `/teacher/groups/${group.id}/materials`, { method: item ? 'PUT' : 'POST', body: data });
      await onDone();
    }, body);
    if (!ok) focusFirstError();
  };
  return (
    <form noValidate className="grid gap-5 border border-line p-5 sm:p-8" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h2 className="text-2xl">{t(item ? 'editMaterial' : 'newMaterial')}</h2>
      <Field label={t('materialTitle')} maxLength={200} value={value.title} error={errors.title} onChange={(event) => set({ title: event.target.value })} />
      <TextField label={t('text')} maxLength={5000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
      <Field label={t('materialLink')} type="url" inputMode="url" hint={t('materialLinkHint')} value={value.url} error={errors.url} onChange={(event) => set({ url: event.target.value })} />
      <FilePicker files={value.files} error={errors.fileIds} onChange={(next) => change((current) => ({ ...current, files: next(current.files) }))} />
      <SelectField label={t('lesson')} value={value.lessonId ?? ''} error={errors.lessonId} onChange={(event) => set({ lessonId: event.target.value || null })}><option value="">{t('noLesson')}</option>{lessons.data?.map((lesson) => <option key={lesson.id} value={lesson.id}>{dateTime(lesson.startsAt)}{lesson.topic && `, ${lesson.topic}`}</option>)}</SelectField>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" loading={draft.busy}>{t('save')}</Button><Button variant="quiet" onClick={onClose}>{t('close')}</Button></div>
    </form>
  );
}

export function TeacherMaterials({ lessonId }: { lessonId?: string }) {
  const { t } = useCourse();
  const group = useGroup();
  const queries = useQueryClient();
  const materials = useMaterials(group.id);
  const [editing, setEditing] = useState<string | null>(lessonId ? 'new' : null);
  const reload = async () => { await Promise.all([materials.refetch(), queries.invalidateQueries({ queryKey: ['lesson'] })]); setEditing(null); };
  return (
    <div className="grid max-w-4xl gap-8">
      {!group.archived && (editing === 'new' ? <MaterialForm item={null} lessonId={lessonId} onDone={reload} onClose={() => setEditing(null)} /> : <Button className="justify-self-start" onClick={() => setEditing('new')}>{t('newMaterial')}</Button>)}
      <Loadable query={materials}>
        {(rows) => rows.length ? (
          <ul className={LIST}>
            {rows.map((item) => editing === item.id ? <li key={item.id} className="py-6"><MaterialForm item={item} onDone={reload} onClose={() => setEditing(null)} /></li> : (
              <MaterialView key={item.id} item={item}>{!group.archived && <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => setEditing(item.id)}>{t('edit')}</Button><Confirm label={t('delete')} title={t('deleteMaterial')} text={t('deleteMaterialText')} action={async () => { await api(`/teacher/materials/${item.id}`, { method: 'DELETE' }); await reload(); }} /></div>}</MaterialView>
            ))}
          </ul>
        ) : <Empty title={t('noMaterials')} text={t('noMaterialsTeacher')} />}
      </Loadable>
    </div>
  );
}

// Jurnal, şagirdlər, qayda

export function TeacherJournal() {
  const { t } = useCourse();
  const group = useGroup();
  const query = useQuery({ queryKey: ['journal', group.id], queryFn: () => api<Journal>(`/teacher/groups/${group.id}/journal`) });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async (kind: 'xlsx' | 'pdf', month = '') => {
    setBusy(kind + month);
    setError(null);
    await download(`/teacher/groups/${group.id}/journal.${kind}${month && `?month=${month}`}`, `${t('journalFile', { name: group.name })}${month && ` ${month}`}.${kind}`).catch((reason: unknown) => setError(messageOf(reason)));
    setBusy(null);
  };
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap gap-3"><Button variant="secondary" loading={busy === 'xlsx'} onClick={() => void save('xlsx')}>{t('excel')}</Button><Button variant="secondary" loading={busy === 'pdf'} onClick={() => void save('pdf')}>{t('pdf')}</Button></div>
      {error && <Notice tone="bad">{error}</Notice>}
      <Loadable query={query}>{(data) => <JournalTable data={data} onMonth={(month) => void save('xlsx', month)} busy={busy !== null} studentHref={(id) => `/muellim/qrup/${group.id}/sagird/${id}`} workHref={(work) => workHref('muellim', work)} lessonHref={(id) => `/muellim/ders/${id}`} />}</Loadable>
    </div>
  );
}

export function StudentReport({ studentId }: { studentId: string }) {
  const { t } = useCourse();
  const group = useGroup();
  const query = useQuery({ queryKey: ['report', group.id, studentId], queryFn: () => api<GradeReport>(`/teacher/groups/${group.id}/students/${studentId}/grades`) });
  return <Loadable query={query}>{(data) => <><BackLink href={`/muellim/qrup/${group.id}/jurnal`}>{t('toJournal')}</BackLink><h2 className="mb-6 text-3xl">{data.student.name}</h2><Report data={data} /></>}</Loadable>;
}

function ClassCode() {
  const { t } = useCourse();
  const group = useGroup();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const reload = () => queries.invalidateQueries({ queryKey: ['group', group.id] });
  const renew = async () => { await api(`/teacher/groups/${group.id}/code`, { method: 'POST' }); await reload(); setMessage(null); };
  const open = async () => { setBusy(true); await renew().catch((reason: unknown) => setMessage({ tone: 'bad', text: messageOf(reason) })); setBusy(false); };
  const copy = () => navigator.clipboard.writeText(`${window.location.origin}/qosul?kod=${group.joinCode}`).then(() => setMessage({ tone: 'good', text: t('linkCopied') }), () => setMessage({ tone: 'bad', text: t('copyFailed') }));
  return (
    <div className="grid justify-items-start gap-4">
      {group.joinCode ? (
        <>
          <p className="display nums text-5xl tracking-wide">{group.joinCode.slice(0, 4)}-{group.joinCode.slice(4)}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => void copy()}><Copy aria-hidden className="size-5" />{t('copyLink')}</Button>
            <Confirm label={t('renewCode')} title={t('renewCodeTitle')} text={t('renewCodeText')} action={renew} />
            <Confirm label={t('closeCode')} title={t('closeCodeTitle')} text={t('closeCodeText')} action={async () => { await api(`/teacher/groups/${group.id}/code`, { method: 'DELETE' }); await reload(); }} />
          </div>
        </>
      ) : <Button variant="secondary" loading={busy} onClick={() => void open()}>{t('openCode')}</Button>}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </div>
  );
}

export function StudentTable({ students, remove, href }: { students: GroupStudent[]; remove?: (id: string) => Promise<unknown>; href?: (id: string) => string }) {
  const { t } = useCourse();
  const { day } = useDates();
  if (!students.length) return <Empty title={t('noStudents')} text={t('noStudentsText')} />;
  return (
    <Table label={t('tabs.students')} head={[t('student'), t('joined'), t('state'), t('actions')]}>
      {students.map((student) => (
        <tr key={student.id} className="border-b border-line">
          <th scope="row" className="py-2 pr-4 font-normal"><span className="block font-semibold">{href ? <Link href={href(student.id)} className="inline-flex min-h-11 items-center hover:underline">{student.name}</Link> : student.name}</span><span className="text-muted">{student.email}</span></th>
          <td className="pr-4 whitespace-nowrap">{day(student.joinedAt)}</td>
          <td className="pr-4">{student.invited ? <span className="text-warn">{t('invited')}</span> : t('active')}</td>
          <td className="py-2">{remove && <Confirm label={t('removeStudent')} title={t('removeStudentTitle', { name: student.name })} text={t('removeStudentText')} action={() => remove(student.id)} />}</td>
        </tr>
      ))}
    </Table>
  );
}

export function TeacherStudents() {
  const { t } = useCourse();
  const group = useGroup();
  const queries = useQueryClient();
  const students = useQuery({ queryKey: ['students', group.id], queryFn: () => api<GroupStudent[]>(`/teacher/groups/${group.id}/students`) });
  const remove = async (id: string) => { await api(`/teacher/groups/${group.id}/students/${id}`, { method: 'DELETE' }); await Promise.all([students.refetch(), queries.invalidateQueries({ queryKey: ['group', group.id] })]); };
  return (
    <>
      {!group.archived && <Section title={t('classCode')} text={t('classCodeText')}><ClassCode /></Section>}
      <Section title={t('tabs.students')}><Loadable query={students}>{(rows) => <StudentTable students={rows} href={(id) => `/muellim/qrup/${group.id}/sagird/${id}`} remove={group.archived ? undefined : remove} />}</Loadable></Section>
    </>
  );
}

function PolicyForm({ data }: { data: GradePolicy }) {
  const { t } = useCourse();
  const group = useGroup();
  const queries = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const { value, change, errors, ...draft } = useDraft(data);
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(policySchema, async (body) => {
      await api(`/teacher/groups/${group.id}/policy`, { method: 'PUT', body });
      await Promise.all(['group', 'journal', 'report', 'policy'].map((key) => queries.invalidateQueries({ queryKey: [key, group.id] })));
    });
    if (ok) setDone(t('policySaved')); else focusFirstError();
  };
  return <><p className="mb-8 max-w-[65ch] text-lg">{t('policyText')}</p>{group.archived ? <p className="text-muted">{t('archived')}</p> : <><div className="pb-10"><PolicyFields value={value} onChange={change} errors={errors} /></div><SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} /></>}</>;
}
export function TeacherPolicy() {
  const group = useGroup();
  const query = useQuery({ queryKey: ['policy', group.id], queryFn: () => api<GradePolicy>(`/teacher/groups/${group.id}/policy`), refetchOnWindowFocus: false, staleTime: 0 });
  return <Loadable query={query}>{(data) => <PolicyForm data={data} />}</Loadable>;
}
