'use client';

import { type AttendanceStatus, ATTENDANCE_STATUSES, QR_STEP_SECONDS, type QrView, type RosterRow, type TeacherLesson } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { Check as CheckIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { useLabels } from '@/lib/use-labels';
import { useLive } from '@/lib/use-live';
import { BackLink } from '../admin/form-parts';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { LIST } from './parts';

function Reason({ lessonId, student, disabled, onAnswer }: { lessonId: string; student: RosterRow; disabled: boolean; onAnswer: (accepted: boolean) => Promise<unknown> }) {
  const { t } = useCourse();
  const [busy, setBusy] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reason = student.reason!;
  const answer = async (accept: boolean) => {
    setBusy(accept);
    setError(null);
    try {
      await api(`/teacher/lessons/${lessonId}/reasons/${student.id}`, { method: 'POST', body: { accept } });
      await onAnswer(accept);
    } catch (failure) {
      setError(messageOf(failure));
    }
    setBusy(null);
  };
  return (
    <div className="mt-2 grid gap-3 border border-line p-4">
      <p><b>{t('reasonFrom')}</b> <span className="break-words whitespace-pre-line">{reason.text}</span></p>
      {reason.state === 'NEW' ? !disabled && <div className="flex flex-wrap gap-3"><Button variant="secondary" loading={busy === true} disabled={busy !== null} onClick={() => void answer(true)}>{t('acceptReason')}</Button><Button variant="quiet" loading={busy === false} disabled={busy !== null} onClick={() => void answer(false)}>{t('declineReason')}</Button></div> : <p className="text-muted">{t(`reasonStates.${reason.state}`)}</p>}
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

/** Sayt təklif edir, müəllim təsdiqləyir. Təklif heç vaxt özü yazılmır. */
export function Attendance({ data, reload }: { data: TeacherLesson; reload: () => Promise<unknown> }) {
  const course = useCourse();
  const { t } = course;
  const { time } = useDates();
  const { dateTime } = useLabels();
  const [marks, setMarks] = useState(() => new Map(data.roster.map((item) => [item.id, item.status])));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [now] = useState(() => Date.now());
  const markOf = (item: RosterRow) => marks.get(item.id) ?? null;
  const changed = data.roster.filter((item) => markOf(item) !== item.status);
  const suggested = data.roster.filter((item) => item.suggestion && !markOf(item));
  const put = (list: [string, AttendanceStatus | null][]) => { setMessage(null); setMarks((current) => new Map([...current, ...list])); };
  const save = async () => {
    setBusy(true);
    try {
      await api(`/teacher/lessons/${data.id}/attendance`, { method: 'PUT', body: { marks: changed.map((item) => ({ studentId: item.id, status: markOf(item) })) } });
      await reload();
      setMessage({ tone: 'good', text: t('attendanceSaved') });
    } catch (reason) {
      setMessage({ tone: 'bad', text: messageOf(reason) });
    } finally {
      setBusy(false);
    }
  };
  const note = ({ presence }: RosterRow) => {
    if (presence.via === 'qr') return t('scannedAt', { time: time(presence.at!) });
    if (presence.via !== 'room') return null;
    return presence.at ? t('wasIn', { time: time(presence.at), count: presence.minutes, percent: presence.percent ?? 0 }) : t('wasNotIn');
  };
  if (!data.roster.length) return <p className="text-muted">{t('noStudents')}</p>;
  if (data.cancelled) return <p className="text-muted">{t('cancelledAttendance')}</p>;
  const later = Date.parse(data.startsAt) > now + 30 * 60_000;
  const reasons = data.roster.filter((item) => item.reason);
  if (later) return <div className="grid gap-4"><p className="text-muted">{t('attendanceLater')}</p>{reasons.length > 0 && <ul className={LIST}>{reasons.map((student) => <li key={student.id} className="border-b border-line py-3"><p className="font-semibold">{student.name}</p><Reason lessonId={data.id} student={student} disabled={data.archived} onAnswer={reload} /></li>)}</ul>}</div>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-5">
      {!data.archived && suggested.length > 0 ? (
        <div className="grid justify-items-start gap-3"><p className="max-w-[60ch]">{t('suggestText', { count: suggested.length })}</p><Button onClick={() => put(suggested.map((item) => [item.id, item.suggestion]))}>{t('takeSuggestions')}</Button></div>
      ) : !data.archived && data.roster.some((item) => !markOf(item)) && <Button variant="secondary" onClick={() => put(data.roster.filter((item) => !markOf(item)).map((item) => [item.id, 'PRESENT']))}>{t('allPresent')}</Button>}
      <ul className={`w-full ${LIST}`}>
        {data.roster.map((student) => {
          const text = note(student);
          return (
            <li key={student.id} className="border-b border-line py-3">
              <fieldset disabled={data.archived} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <legend className="float-left"><span className="block font-semibold">{student.name}</span>{(text || student.suggestion) && <span className="nums block text-muted">{[text, student.suggestion && student.suggestion !== student.status && t('suggestion', { status: course.state(student.suggestion) })].filter(Boolean).join('. ')}</span>}</legend>
                <div className="flex flex-wrap gap-1">
                  {ATTENDANCE_STATUSES.map((status) => (
                    <label key={status} className="flex min-h-11 items-center border border-line px-3 has-checked:border-accent has-checked:bg-accent has-checked:font-semibold has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
                      <input type="radio" className="sr-only" name={`mark-${student.id}`} checked={markOf(student) === status} onChange={() => put([[student.id, status]])} />{course.state(status)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {student.reason && <Reason lessonId={data.id} student={student} disabled={data.archived} onAnswer={async (accepted) => { await reload(); if (accepted) put([[student.id, 'EXCUSED']]); }} />}
            </li>
          );
        })}
      </ul>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {!data.archived && <Button loading={busy} disabled={!changed.length} onClick={() => void save()}>{t('saveAttendance')}</Button>}
      {data.history.length > 0 && (
        <details className="w-full"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-medium underline underline-offset-4">{t('history')}</summary>
          <ul className={`mt-2 ${LIST}`}>{data.history.map((item, index) => <li key={index} className="border-b border-line py-2"><span className="font-semibold">{item.name}</span>: {t('changed', { from: item.from ? course.state(item.from) : t('unmarked'), to: item.to ? course.state(item.to) : t('unmarked') })} <span className="text-muted">{item.by}, {dateTime(item.at)}</span></li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Qr({ id, initial }: { id: string; initial: QrView }) {
  const { t } = useCourse();
  const { data, stale, refresh } = useLive<QrView>(`lesson:${id}`, () => api(`/teacher/lessons/${id}/qr`, { method: 'POST' }), initial);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), data.seconds * 1000 + 150);
    return () => clearTimeout(timer);
  }, [data, refresh]);
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <div className="grid gap-4">
        {/* Dəyişən, serverin çəkdiyi SVG-dir: next/image burada heç nə qazandırmır. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;utf8,${encodeURIComponent(data.svg)}`} alt={t('qrAlt')} width={576} height={576} className="aspect-square h-auto w-full bg-white" />
        <div aria-hidden className="h-2 border border-line"><div key={data.url} className="h-full origin-left bg-accent motion-safe:animate-[shrink_linear_forwards]" style={{ animationDuration: `${data.seconds}s` }} /></div>
        {stale && <Notice tone="bad">{t('qrStale')}</Notice>}
        <p className="text-muted">{t('qrText', { seconds: QR_STEP_SECONDS })}</p>
      </div>
      <div><p role="status" className="display nums text-5xl">{t('scannedCount', { count: data.scanned.length, total: data.total })}</p><ul className={`mt-5 ${LIST}`}>{data.scanned.map((student) => <li key={student.id} className="flex min-h-12 items-center gap-2 border-b border-line text-lg"><CheckIcon aria-hidden className="size-5 text-good" />{student.name}</li>)}</ul></div>
    </div>
  );
}
export function QrScreen({ id }: { id: string }) {
  const { t } = useCourse();
  const query = useQuery({ queryKey: ['qr', id], queryFn: () => api<QrView>(`/teacher/lessons/${id}/qr`, { method: 'POST' }), refetchOnWindowFocus: false, gcTime: 0, retry: false });
  return <><BackLink href={`/muellim/ders/${id}`}>{t('toLesson')}</BackLink><PageHead title={t('qrTitle')} /><Loadable query={query}>{(data) => <Qr id={id} initial={data} />}</Loadable></>;
}
