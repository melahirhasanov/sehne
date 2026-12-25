'use client';

import { type AdminPollRow, type AdminStage, type EventCertificates, type EventLiveSettings, type EventPollInput, eventPollSchema, type LiveQuestion, type QuestionStatus, stageRoom } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowBigUp, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLive } from '@/lib/use-live';
import { Act } from '../room/panels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm, Modal } from '../ui/confirm';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { BackLink, Rows } from './form-parts';

function Questions({ rows, empty, children }: { rows: LiveQuestion[]; empty: string; children: (row: LiveQuestion) => ReactNode }) {
  const t = useTranslations('adminStage');
  if (!rows.length) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="border-t border-line">
      {rows.map((row) => (
        <li key={row.id} className="grid gap-3 border-b border-line py-4">
          <div><p className="text-lg font-semibold break-words">{row.text}</p><p className="flex flex-wrap items-center gap-x-4 text-muted"><span>{row.name || t('anonymous')}</span><span className="nums inline-flex items-center gap-1"><ArrowBigUp aria-hidden className="size-5" />{t('votes', { count: row.votes })}</span></p></div>
          <div className="flex flex-wrap gap-2">{children(row)}</div>
        </li>
      ))}
    </ul>
  );
}

function PollDialog({ poll, save }: { poll?: AdminPollRow; save: (body: EventPollInput) => Promise<unknown> }) {
  const t = useTranslations('adminStage');
  const [open, setOpen] = useState(false);
  const { value, set, errors, ...draft } = useDraft<EventPollInput>({ question: poll?.question ?? '', options: poll?.options.map((option) => option.text) ?? ['', ''] });
  const submit = async () => {
    if (!(await draft.submit(eventPollSchema, save))) return void focusFirstError();
    setOpen(false);
    if (!poll) set({ question: '', options: ['', ''] });
  };
  return (
    <Modal trigger={<Button variant="secondary">{t(poll ? 'editPoll' : 'newPoll')}</Button>} title={t(poll ? 'editPoll' : 'newPoll')} text={t('pollText')} open={open} onOpenChange={setOpen}>
      <Field label={t('pollQuestion')} maxLength={200} value={value.question} error={errors.question} onChange={(event) => set({ question: event.target.value })} />
      <Rows items={value.options.map((text) => ({ text }))} onChange={(rows) => set({ options: rows.map((row) => row.text) })} empty={t('noOptions')} add={t('addOption')} create={() => ({ text: '' })} name={(row, index) => row.text || String(index + 1)}>
        {(row, update, index) => <Field label={t('option', { number: index + 1 })} maxLength={100} value={row.text} error={errors[`options.${index}`]} onChange={(event) => update({ text: event.target.value })} />}
      </Rows>
      {errors.options && <Notice tone="bad">{errors.options}</Notice>}
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void submit()}>{t('savePoll')}</Button>
    </Modal>
  );
}

function PollRow({ poll, act }: { poll: AdminPollRow; act: (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => Promise<void> }) {
  const t = useTranslations('adminStage');
  const path = `/admin/live/polls/${poll.id}`;
  return (
    <li className="grid gap-3 border-b border-line py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6"><h3 className="font-body text-lg font-semibold tracking-normal break-words [font-stretch:normal]">{poll.question}</h3><p className="text-muted">{t(`pollStatus.${poll.status}`)}, {t('votes', { count: poll.total })}{poll.onScreen && `, ${t('onScreenNow')}`}</p></div>
      <ul className="grid gap-2">
        {poll.options.map((option, index) => {
          const share = poll.total ? Math.round((option.votes / poll.total) * 100) : 0;
          return <li key={index}><p className="flex justify-between gap-4"><span className="min-w-0 break-words">{option.text}</span><span className="nums shrink-0">{option.votes} ({share}%)</span></p><div aria-hidden className="mt-1 h-2 bg-surface"><div className="h-full bg-accent" style={{ width: `${share}%` }} /></div></li>;
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {poll.status !== 'OPEN' && <Act variant="primary" run={() => act(`${path}/status`, 'PUT', { status: 'OPEN' })}>{t(poll.status === 'DRAFT' ? 'start' : 'startAgain')}</Act>}
        {poll.status === 'OPEN' && <Act variant="primary" run={() => act(`${path}/status`, 'PUT', { status: 'CLOSED' })}>{t('finish')}</Act>}
        {poll.status !== 'DRAFT' && <Act run={() => act(`${path}/screen`, 'PUT', { on: !poll.onScreen })}>{t(poll.onScreen ? 'offScreen' : 'toScreen')}</Act>}
        {poll.status === 'DRAFT' && <PollDialog poll={poll} save={(body) => act(path, 'PUT', body)} />}
        <Confirm label={t('delete')} title={t('deletePoll')} text={t('deletePollText', { count: poll.total })} action={() => act(path, 'DELETE')} />
      </div>
    </li>
  );
}

function Certificates({ id, on, change }: { id: string; on: boolean; change: (on: boolean) => void }) {
  const t = useTranslations('adminStage');
  const query = useQuery({ queryKey: ['event-certificates', id, on], queryFn: () => api<EventCertificates>(`/admin/events/${id}/certificates`) });
  return (
    <Section title={t('certificates')} text={t('certificatesText')}>
      <Check checked={on} onChange={(event) => change(event.target.checked)}>{t('certificatesOn')}</Check>
      <Loadable query={query}>{(data) => <p className="nums text-muted">{t(data.ended ? 'certificatesDone' : 'certificatesLater', { visitors: data.visitors, issued: data.issued })}</p>}</Loadable>
    </Section>
  );
}

function Panel({ id, initial }: { id: string; initial: AdminStage }) {
  const t = useTranslations('adminStage');
  const me = useCurrentUser();
  const { data, stale, refresh } = useLive(`${stageRoom(initial.slug)}:admin`, useCallback(() => api<AdminStage>(`/admin/events/${id}/live`), [id]), initial);
  const [error, setError] = useState<string | null>(null);
  const act = async (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => { await api(path, { method, body }); await refresh(); };
  const settings = (changes: Partial<EventLiveSettings>) => { setError(null); void act(`/admin/events/${id}/live`, 'PUT', { ...data.settings, ...changes }).catch((reason: unknown) => setError(messageOf(reason))); };
  const of = (status: QuestionStatus) => data.questions.filter((row) => row.status === status);
  const mark = (row: LiveQuestion, status: QuestionStatus) => act(`/admin/live/questions/${row.id}`, 'PUT', { status });
  const shown = of('SHOWN').toSorted((a, b) => b.votes - a.votes);
  const page = `/tedbirler/${data.slug}/canli`;
  const outside = (href: string, label: string) => <Button asChild variant="secondary"><a href={href} target="_blank" rel="noreferrer">{label}<ExternalLink aria-hidden className="size-5" /></a></Button>;
  return (
    <>
      <BackLink href={`/admin/tedbirler/${id}`}>{data.title}</BackLink>
      <PageHead title={t('title')} text={t('text')}>{data.onSite && <div className="flex flex-wrap gap-3">{outside(page, t('openPage'))}{outside(`${page}/ekran`, t('openScreen'))}</div>}</PageHead>
      {!data.onSite ? <Notice className="mb-6">{t('notOnSite')}</Notice> : !data.open && <Notice className="mb-6">{t('over')}</Notice>}
      {stale && <Notice className="mb-6">{t('offline')}</Notice>}
      {error && <Notice tone="bad" className="mb-6">{error}</Notice>}
      <Section title={t('settings')}>
        <Check checked={data.settings.questionsOpen} onChange={(event) => settings({ questionsOpen: event.target.checked })}>{t('questionsOpen')}</Check>
        <Check checked={data.settings.moderated} onChange={(event) => settings({ moderated: event.target.checked })}>{t('moderated')}</Check>
        <p className="text-muted">{t('moderatedText')}</p>
      </Section>
      {(data.settings.moderated || of('WAITING').length > 0) && (
        <Section title={t('waiting', { count: of('WAITING').length })} text={t('waitingText')}>
          <Questions rows={of('WAITING').toReversed()} empty={t('noWaiting')}>{(row) => <><Act variant="primary" run={() => mark(row, 'SHOWN')}>{t('show')}</Act><Act run={() => mark(row, 'ON_SCREEN')}>{t('toScreen')}</Act><Act run={() => mark(row, 'HIDDEN')}>{t('hide')}</Act></>}</Questions>
        </Section>
      )}
      {of('ON_SCREEN').length > 0 && <Section title={t('onScreen')}><Questions rows={of('ON_SCREEN')} empty="">{(row) => <><Act variant="primary" run={() => mark(row, 'ANSWERED')}>{t('answered')}</Act><Act run={() => mark(row, 'SHOWN')}>{t('offScreen')}</Act></>}</Questions></Section>}
      <Section title={t('shown', { count: shown.length })} text={t('shownText')}>
        <Questions rows={shown} empty={t('noQuestions')}>{(row) => <><Act variant="primary" run={() => mark(row, 'ON_SCREEN')}>{t('toScreen')}</Act><Act run={() => mark(row, 'ANSWERED')}>{t('answered')}</Act><Act run={() => mark(row, 'HIDDEN')}>{t('hide')}</Act></>}</Questions>
      </Section>
      <Section title={t('polls')} text={t('pollsText')}>
        <div className="grid justify-items-start gap-5">
          <PollDialog save={(body) => act(`/admin/events/${id}/live/polls`, 'POST', body)} />
          {data.polls.length ? <ul className="w-full border-t border-line">{data.polls.map((poll) => <PollRow key={poll.id} poll={poll} act={act} />)}</ul> : <p className="text-muted">{t('noPolls')}</p>}
        </div>
      </Section>
      {me.permissions.includes('certificate.manage') && <Certificates id={id} on={data.settings.certificates} change={(certificates) => settings({ certificates })} />}
      {[...of('ANSWERED'), ...of('HIDDEN')].length > 0 && (
        <Section title={t('past')}><Questions rows={[...of('ANSWERED'), ...of('HIDDEN')]} empty="">{(row) => <><span className="inline-flex min-h-11 items-center pr-3 text-muted">{t(row.status === 'HIDDEN' ? 'isHidden' : 'isAnswered')}</span><Act run={() => mark(row, 'SHOWN')}>{t('back')}</Act></>}</Questions></Section>
      )}
    </>
  );
}

export function StageAdmin({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['admin-stage', id], queryFn: () => api<AdminStage>(`/admin/events/${id}/live`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <Loadable query={query}>{(data) => <Panel key={id} id={id} initial={data} />}</Loadable>;
}
