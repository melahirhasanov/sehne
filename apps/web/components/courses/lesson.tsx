'use client';

import { absenceReasonSchema, type QrScanResult, type StudentLesson } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { ScanLine } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCamera } from '@/lib/use-camera';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { BackLink } from '../admin/form-parts';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';
import { Loadable, Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { MaterialView } from './group';
import { LIST, LongText, StateTag } from './parts';
import { Recordings } from './recordings';

function ReasonForm({ lesson, reload }: { lesson: StudentLesson; reload: () => Promise<unknown> }) {
  const { t } = useCourse();
  const { value, set, errors, ...draft } = useDraft({ text: lesson.reason?.text ?? '' });
  const [sent, setSent] = useState(false);
  const send = async () => {
    setSent(false);
    if (await draft.submit(absenceReasonSchema, async (body) => { await api(`/student/lessons/${lesson.id}/reason`, { method: 'POST', body }); await reload(); })) setSent(true);
    else focusFirstError();
  };
  return (
    <form noValidate className="grid max-w-2xl gap-4" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <TextField label={t('myReason')} hint={t('myReasonHint')} rows={3} maxLength={1000} value={value.text} error={errors.text} onChange={(event) => { setSent(false); set({ text: event.target.value }); }} />
      {draft.failure && !errors.text && <Notice tone="bad">{draft.failure}</Notice>}
      {sent && <Notice tone="good">{t('reasonSent')}</Notice>}
      <Button type="submit" variant="secondary" className="justify-self-start" loading={draft.busy}>{t(lesson.reason ? 'sendReasonAgain' : 'sendReason')}</Button>
    </form>
  );
}

export function StudentLessonPage({ id }: { id: string }) {
  const { t } = useCourse();
  const { weekday, range } = useDates();
  const query = useQuery({ queryKey: ['my-lesson', id], queryFn: () => api<StudentLesson>(`/student/lessons/${id}`) });
  return (
    <Loadable query={query}>
      {(lesson) => (
        <>
          <BackLink href={`/sagird/qrup/${lesson.group.id}/dersler`}>{t('toGroup', { name: lesson.group.name })}</BackLink>
          <PageHead title={lesson.topic || t('noTopic')} text={`${weekday(lesson.startsAt)}, ${range(lesson.startsAt, lesson.endsAt)}${lesson.place && `, ${lesson.place}`}`}>{lesson.cancelled ? <span className="font-medium text-bad">{t('cancelled')}</span> : lesson.attendance && <StateTag state={lesson.attendance} />}</PageHead>
          {!lesson.cancelled && (lesson.phase !== 'off' || lesson.link) && lesson.phase !== 'over' && (
            <Section title={t('videoLesson')}>
              <div className="grid justify-items-start gap-4">
                {lesson.phase !== 'off' && <p className="max-w-[60ch] text-lg">{t(`studentPhase.${lesson.phase}`)}</p>}
                <div className="flex flex-wrap gap-3">
                  {(lesson.phase === 'open' || lesson.phase === 'ready') && <Button asChild><Link href={`/otaq/${id}`}>{t('joinLesson')}</Link></Button>}
                  {lesson.link && <Button asChild variant="secondary"><a href={lesson.link} target="_blank" rel="noreferrer">{t('outsideLink')}</a></Button>}
                </div>
              </div>
            </Section>
          )}
          {lesson.note && <Section title={t('lessonNote')}><LongText className="text-lg">{lesson.note}</LongText></Section>}
          {lesson.recordings.length > 0 && <Section title={t('recordings')} text={t('recordingsText')}><Recordings rows={lesson.recordings} /></Section>}
          <Section title={t('tabs.materials')}>{lesson.materials.length ? <ul className={LIST}>{lesson.materials.map((item) => <MaterialView key={item.id} item={item} />)}</ul> : <p className="text-muted">{t('noLessonMaterials')}</p>}</Section>
          {(lesson.canExplain || lesson.reason) && (
            <Section title={t(lesson.attendance === 'ABSENT' ? 'wasAbsent' : 'cannotCome')}>
              <div className="grid gap-5">{lesson.reason && <p><b>{t(`reasonStates.${lesson.reason.state}`)}</b> <span className="break-words whitespace-pre-line">{lesson.reason.text}</span></p>}{lesson.canExplain && <ReasonForm lesson={lesson} reload={query.refetch} />}</div>
            </Section>
          )}
        </>
      )}
    </Loadable>
  );
}

/** QR-ın içində sayt linki var: telefonun öz kamerası da açır, sayt içindən də oxutmaq olur. */
const codeOf = (text: string) => { try { return new URL(text).searchParams.get('kod') ?? text; } catch { return text; } };

export function ScanPage({ code }: { code: string }) {
  const { t } = useCourse();
  const [busy, setBusy] = useState(Boolean(code));
  const [result, setResult] = useState<QrScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef('');
  const send = useCallback(async (value: string) => {
    if (sent.current === value) return;
    sent.current = value;
    setBusy(true);
    setError(null);
    await api<QrScanResult>('/student/attendance/scan', { method: 'POST', body: { code: value } }).then(setResult, (reason: unknown) => setError(reason instanceof ApiFailure && reason.code === 'VALIDATION_FAILED' ? t('badCode') : messageOf(reason)));
    setBusy(false);
  }, [t]);
  const { video, state, start, stop } = useCamera((text) => { void send(codeOf(text)); });
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => void send(code));
    return () => clearTimeout(timer);
  }, [code, send]);
  useEffect(() => { if (result) stop(); }, [result, stop]);
  if (result) return <><PageHead title={t(result.status === 'LATE' ? 'scannedLate' : 'scannedOk')} text={result.lesson.topic || undefined} /><p className="mb-6 max-w-[60ch] text-lg">{t('scannedText')}</p><Button asChild variant="secondary"><Link href={`/sagird/ders/${result.lesson.id}`}>{t('toLesson')}</Link></Button></>;
  const running = state === 'on' || state === 'starting';
  return (
    <>
      <PageHead title={t('scanTitle')} text={t('scanText')} />
      <div className="grid max-w-xl justify-items-start gap-5">
        {error && <Notice tone="bad">{error}</Notice>}
        {busy && <Loading />}
        <video ref={video} muted playsInline aria-label={t('scanTitle')} className={running ? 'aspect-square w-full border border-line bg-ink object-cover' : 'hidden'} />
        {(state === 'denied' || state === 'missing' || state === 'insecure') && <Notice tone="bad">{t(`camera.${state}`)}</Notice>}
        {running ? <Button variant="secondary" onClick={stop}>{t('stopCamera')}</Button> : <Button onClick={() => { sent.current = ''; start(); }}><ScanLine aria-hidden className="size-5" />{t('startCamera')}</Button>}
      </div>
    </>
  );
}
