'use client';

import { type AdminRequest, REQUEST_STATUSES, type RequestBoard, type RequestCard, type RequestStatus } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { bakuDate } from '@/lib/baku-date';
import { messageOf } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { BackLink } from './form-parts';

function useDay() {
  const months = useTranslations('months');
  return (day: string) => {
    const date = bakuDate(`${day}T12:00:00Z`);
    return `${date.day} ${months(date.month)} ${date.year}`;
  };
}

function StatusSelect({ row, onDone, label }: { row: RequestCard; onDone: () => Promise<unknown>; label: string }) {
  const t = useTranslations('adminRequests');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const change = async (status: RequestStatus) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/admin/requests/${row.id}/status`, { method: 'PUT', body: { status } });
      await onDone();
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  return <SelectField label={label} value={row.status} disabled={busy} error={error} onChange={(event) => void change(event.target.value as RequestStatus)}>{REQUEST_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}</SelectField>;
}

export function Requests() {
  const t = useTranslations('adminRequests');
  const day = useDay();
  const router = useRouter();
  const q = useSearchParams().get('q') ?? '';
  const board = useQuery({ queryKey: ['requests', q], queryFn: () => api<RequestBoard>(`/admin/requests?${new URLSearchParams({ q })}`), placeholderData: keepPreviousData, staleTime: 0 });
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q')).trim();
    router.replace(`/admin/sorgular${text ? `?${new URLSearchParams({ q: text })}` : ''}`, { scroll: false });
  };
  return (
    <>
      <PageHead title={t('list')} text={t('listText')} />
      <form className="mb-8 grid max-w-2xl items-end gap-4 sm:grid-cols-[1fr_auto]" onSubmit={find}><Field key={q} label={t('search')} name="q" type="search" maxLength={100} defaultValue={q} /><Button type="submit" variant="secondary">{t('find')}</Button></form>
      <Loadable query={board}>
        {(data) => !REQUEST_STATUSES.some((status) => data[status].total) ? <Empty title={t(q ? 'notFound' : 'empty')} text={t(q ? 'notFoundText' : 'emptyText')} /> : (
          <div className="grid gap-x-6 gap-y-10 md:grid-cols-2 2xl:grid-cols-4">
            {REQUEST_STATUSES.map((status) => (
              <section key={status} className="min-w-0">
                <h2 className="flex items-baseline justify-between gap-3 border-b-2 border-line pb-2 text-2xl">{t(`statuses.${status}`)}<span className="nums">{data[status].total}</span></h2>
                {!data[status].items.length ? <p className="py-4 text-muted">{t('none')}</p> : (
                  <ul>
                    {data[status].items.map((row) => (
                      <li key={row.id} className="grid gap-3 border-b border-line py-4">
                        <div>
                          <Link href={`/admin/sorgular/${row.id}`} className="inline-flex min-h-11 items-center text-lg font-semibold break-words underline underline-offset-4 hover:no-underline">{row.name}</Link>
                          <p>{row.type ?? t('noType')}, {t('guests', { count: row.guests })}</p>
                          <p className="text-muted">{row.day ? day(row.day) : t('noDay')}<br />{t(`budgets.${row.budget}`)}</p>
                          {row.wantedGuest && <p className="break-words">{t('wanted')}: {row.wantedGuest}</p>}
                        </div>
                        <StatusSelect row={row} label={t('status')} onDone={board.refetch} />
                      </li>
                    ))}
                  </ul>
                )}
                {data[status].total > data[status].items.length && <p className="py-4 text-muted">{t('more', { count: data[status].total - data[status].items.length })}</p>}
              </section>
            ))}
          </div>
        )}
      </Loadable>
    </>
  );
}

function Notes({ data, reload }: { data: AdminRequest; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminRequests');
  const { dateTime } = useLabels();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const add = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      await api(`/admin/requests/${data.id}/notes`, { method: 'POST', body: { text } });
      setText('');
      await reload();
    } catch (error) {
      setFailure(messageOf(error));
    }
    setBusy(false);
  };
  return (
    <div className="grid gap-6">
      <form className="grid justify-items-start gap-3" onSubmit={(event) => void add(event)}><div className="w-full"><TextField label={t('note')} rows={2} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} /></div>{failure && <Notice tone="bad">{failure}</Notice>}<Button type="submit" variant="secondary" loading={busy} disabled={!text.trim()}>{t('addNote')}</Button></form>
      {!data.notes.length ? <p className="text-muted">{t('noNotes')}</p> : <ol className="border-t border-line">{data.notes.map((note) => <li key={note.id} className="border-b border-line py-3"><p className="break-words whitespace-pre-line">{note.text}</p><p className="nums mt-1 text-muted">{note.author ?? t('deletedUser')}, {dateTime(note.at)}</p></li>)}</ol>}
    </div>
  );
}

export function RequestDetail({ id }: { id: string }) {
  const t = useTranslations('adminRequests');
  const day = useDay();
  const { dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const [message, setMessage] = useState('');
  const request = useQuery({ queryKey: ['request', id], queryFn: () => api<AdminRequest>(`/admin/requests/${id}`), staleTime: 0 });
  const remove = async () => {
    await api(`/admin/requests/${id}`, { method: 'DELETE' });
    queries.removeQueries({ queryKey: ['request', id] });
    router.push('/admin/sorgular');
  };
  const row = (name: string, value: ReactNode) => <div className="grid gap-x-6 border-b border-line py-3 sm:grid-cols-[12rem_1fr]"><dt className="text-muted">{name}</dt><dd className="min-w-0 font-medium break-words whitespace-pre-line">{value || t('nothing')}</dd></div>;
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline';
  return (
    <>
      <BackLink href="/admin/sorgular">{t('back')}</BackLink>
      <Loadable query={request}>
        {(data) => (
          <>
            <PageHead title={data.name} text={`${t('sent')}: ${dateTime(data.createdAt)}`}><div className="w-56"><StatusSelect row={data} label={t('status')} onDone={async () => { await request.refetch(); setMessage(t('changed')); }} /></div></PageHead>
            <p role="status" className="mb-6 border border-good px-4 py-3 font-medium text-good empty:hidden">{message}</p>
            <Section title={t('contact')}><dl className="border-t border-line">{row(t('email'), <a className={link} href={`mailto:${data.email}`}>{data.email}</a>)}{row(t('phone'), <a className={link} href={`tel:${data.phone.replace(/[^\d+]/g, '')}`}>{data.phone}</a>)}{row(t('language'), data.locale.toUpperCase())}</dl></Section>
            <Section title={t('event')}>
              <dl className="border-t border-line">
                {row(t('type'), data.type ?? t('noType'))}{row(t('day'), data.day ? day(data.day) : t('noDay'))}{row(t('people'), data.guests)}{row(t('budget'), t(`budgets.${data.budget}`))}{row(t('wanted'), data.wantedGuest)}{row(t('services'), data.services.map((item) => t(`service.${item}`)).join(', '))}{row(t('message'), data.message)}
              </dl>
            </Section>
            <Section title={t('notes')} text={t('notesText')}><Notes data={data} reload={request.refetch} /></Section>
            <Confirm label={t('delete')} title={t('deleteTitle')} text={t('deleteText', { name: data.name })} action={remove} />
          </>
        )}
      </Loadable>
    </>
  );
}
