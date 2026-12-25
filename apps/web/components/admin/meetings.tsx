'use client';

import { type EventRoom, type EventRoomInput, eventRoomSchema, type MeetingInput, meetingInputSchema, type MeetingRow, type PersonRef } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Choice } from '../ui/choice';
import { Confirm, Modal } from '../ui/confirm';
import { CopyLink } from '../ui/copy-link';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { BackLink, SaveBar } from './form-parts';

type Rules = Pick<MeetingInput, 'everyone' | 'waiting' | 'hostIds'>;
function RoomRules({ value, set, staff }: { value: Rules; set: (changes: Partial<Rules>) => void; staff: PersonRef[] }) {
  const t = useTranslations('adminMeetings');
  return (
    <div className="grid gap-5">
      <Choice legend={t('mode')} name="mode" value={value.everyone ? 'everyone' : 'stage'} onChange={(mode) => set({ everyone: mode === 'everyone' })} options={[{ value: 'everyone', label: t('everyone') }, { value: 'stage', label: t('stage') }]} />
      <p className="-mt-3 text-sm text-muted">{t(value.everyone ? 'everyoneText' : 'stageText')}</p>
      <div><Check checked={value.waiting} onChange={(event) => set({ waiting: event.target.checked })}>{t('waiting')}</Check><p className="text-sm text-muted">{t('waitingText')}</p></div>
      <fieldset><legend className="font-medium">{t('hosts')}</legend><p className="text-sm text-muted">{t('hostsText')}</p><div className="mt-1 max-h-64 overflow-y-auto">{staff.map((person) => <Check key={person.id} checked={value.hostIds.includes(person.id)} onChange={(event) => set({ hostIds: event.target.checked ? [...value.hostIds, person.id] : value.hostIds.filter((id) => id !== person.id) })}>{person.name}</Check>)}</div></fieldset>
    </div>
  );
}

type Draft = Omit<MeetingInput, 'startsAt' | 'endsAt'> & { startsAt: string | null; endsAt: string | null };
function MeetingDialog({ row, onDone }: { row?: MeetingRow; onDone: () => Promise<unknown> }) {
  const t = useTranslations('adminMeetings');
  const [open, setOpen] = useState(false);
  const staff = useQuery({ queryKey: ['meeting-staff'], queryFn: () => api<PersonRef[]>('/admin/meetings/staff'), enabled: open });
  const { value, set, errors, ...draft } = useDraft<Draft>({ title: row?.title ?? '', startsAt: row?.startsAt ?? null, endsAt: row?.endsAt ?? null, everyone: row?.everyone ?? true, waiting: row?.waiting ?? true, hostIds: row?.hosts.map((host) => host.id) ?? [] });
  const save = async () => {
    const ok = await draft.submit(meetingInputSchema, async (body) => { await api(row ? `/admin/meetings/${row.id}` : '/admin/meetings', { method: row ? 'PUT' : 'POST', body }); await onDone(); });
    if (ok) setOpen(false);
  };
  return (
    <Modal trigger={row ? <Button variant="secondary" aria-label={t('editNamed', { name: row.title })}>{t('edit')}</Button> : <Button>{t('create')}</Button>} title={t(row ? 'editTitle' : 'create')} text={t('formText')} open={open} onOpenChange={setOpen}>
      <Field label={t('name')} maxLength={140} value={value.title} error={errors.title} onChange={(event) => set({ title: event.target.value })} />
      <Field label={t('startsAt')} type="datetime-local" value={toBakuInput(value.startsAt)} error={errors.startsAt} onChange={(event) => { const startsAt = fromBakuInput(event.target.value); set({ startsAt, ...(startsAt && !value.endsAt && { endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString() }) }); }} />
      <Field label={t('endsAt')} type="datetime-local" value={toBakuInput(value.endsAt)} error={errors.endsAt} onChange={(event) => set({ endsAt: fromBakuInput(event.target.value) })} />
      <Loadable query={staff}>{(people) => <RoomRules value={value} set={set} staff={people} />}</Loadable>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void save()}>{t('save')}</Button>
    </Modal>
  );
}

export function Meetings() {
  const t = useTranslations('adminMeetings');
  const { range } = useDates();
  const queries = useQueryClient();
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const query = useQuery({ queryKey: ['meetings', when], queryFn: () => api<MeetingRow[]>(`/admin/meetings?when=${when}`), placeholderData: keepPreviousData, staleTime: 0 });
  const reload = () => queries.invalidateQueries({ queryKey: ['meetings'] });
  return (
    <>
      <PageHead title={t('title')} text={t('text')}><MeetingDialog onDone={reload} /></PageHead>
      {query.data?.some((row) => row.phase === 'off') && <Notice className="mb-6">{t('noVideo')}</Notice>}
      <div className="mb-6"><Choice legend={t('when')} name="when" value={when} onChange={setWhen} options={[{ value: 'upcoming', label: t('upcoming') }, { value: 'past', label: t('past') }]} /></div>
      <Loadable query={query}>
        {(rows) => !rows.length ? <Empty title={t(when === 'past' ? 'noPast' : 'empty')} text={t(when === 'past' ? 'noPastText' : 'emptyText')} /> : (
          <ul className="border-t border-line">
            {rows.map((row) => (
              <li key={row.id} className="grid gap-4 border-b border-line py-5">
                <div><h2 className="text-2xl break-words">{row.title}</h2><p>{range(row.startsAt, row.endsAt)}</p><p className="text-muted">{[row.phase === 'open' && t('openNow'), t(row.everyone ? 'everyone' : 'stage'), row.hosts.length > 0 && t('hostList', { names: row.hosts.map((host) => host.name).join(', ') }), t('guests', { count: row.guests })].filter(Boolean).join('. ')}</p>{row.event && <p><Link className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline" href={`/admin/tedbirler/${row.event.id}/onlayn`}>{t('ofEvent', { name: row.event.name })}</Link></p>}</div>
                {when === 'upcoming' && row.link && <CopyLink label={t('link')} value={row.link} />}
                <div className="flex flex-wrap gap-3">
                  {when === 'upcoming' && <Button asChild variant={row.phase === 'open' ? 'primary' : 'secondary'}><Link href={`/otaq/gorus/${row.id}`}>{t('enter')}</Link></Button>}
                  {!row.event && when === 'upcoming' && <MeetingDialog key={JSON.stringify(row)} row={row} onDone={reload} />}
                  {!row.event && <Confirm label={t('delete')} title={t('deleteTitle')} text={t('deleteText', { name: row.title })} action={async () => { await api(`/admin/meetings/${row.id}`, { method: 'DELETE' }); await reload(); }} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </>
  );
}

function RoomForm({ id, data, reload }: { id: string; data: EventRoom; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminMeetings');
  const [done, setDone] = useState<string | null>(null);
  const { value, set, ...draft } = useDraft<EventRoomInput>({ on: data.room !== null, everyone: data.room?.everyone ?? false, waiting: data.room?.waiting ?? false, hostIds: data.room?.hosts.map((host) => host.id) ?? [] });
  const save = async () => {
    setDone(null);
    if (!(await draft.submit(eventRoomSchema, async (body) => { await api(`/admin/events/${id}/meeting`, { method: 'PUT', body }); await reload(); setDone(t('saved')); }))) focusFirstError();
  };
  return (
    <>
      {!data.video && <Notice className="mb-6">{t('noVideo')}</Notice>}
      {!data.online && <Notice className="mb-6">{t('notOnline')}</Notice>}
      <Section title={t('room')} text={t('roomText')}><Check checked={value.on} onChange={(event) => set({ on: event.target.checked })}>{t('roomOn')}</Check></Section>
      {value.on && <Section title={t('rules')}><RoomRules value={value} set={set} staff={data.staff} /></Section>}
      {data.room && <Section title={t('enterTitle')} text={t('enterText')}><Button asChild variant="secondary"><Link href={`/otaq/gorus/${data.room.id}`}>{t('enter')}</Link></Button></Section>}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function EventRoomPage({ id }: { id: string }) {
  const t = useTranslations('adminMeetings');
  const query = useQuery({ queryKey: ['event-room', id], queryFn: () => api<EventRoom>(`/admin/events/${id}/meeting`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><BackLink href={`/admin/tedbirler/${id}`}>{t('toEvent')}</BackLink><PageHead title={t('eventTitle')} text={t('eventText')} /><Loadable query={query}>{(data) => <RoomForm id={id} data={data} reload={query.refetch} />}</Loadable></>;
}
