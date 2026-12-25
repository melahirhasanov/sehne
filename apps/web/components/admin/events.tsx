'use client';

import { type AdminEventRow, createEventSchema, EMPTY_TEXT, EVENT_STATES, type EventOptions, type EventState, type Paged, TRASH_DAYS } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CalendarClock, Check, History, PencilLine, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { PageHead, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Confirm, Modal } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';

const LOOK: Record<EventState, { icon: typeof Check; color: string }> = {
  draft: { icon: PencilLine, color: 'text-muted' },
  scheduled: { icon: CalendarClock, color: 'text-warn' },
  published: { icon: Check, color: 'text-good' },
  cancelled: { icon: Ban, color: 'text-bad' },
  past: { icon: History, color: 'text-muted' },
  trash: { icon: Trash2, color: 'text-bad' },
};
export function EventStatus({ value }: { value: EventState }) {
  const t = useTranslations('adminEvents.states');
  const { icon: Icon, color } = LOOK[value];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${color}`}><Icon aria-hidden className="size-4" />{t(value)}</span>;
}

export const useEventOptions = () => useQuery({ queryKey: ['event-options'], queryFn: () => api<EventOptions>('/admin/event-options') });

function CreateEvent() {
  const t = useTranslations('adminEvents');
  const router = useRouter();
  const queries = useQueryClient();
  const options = useEventOptions();
  const [open, setOpen] = useState(false);
  const draft = useDraft({ title: EMPTY_TEXT, typeId: '' });
  const types = options.data?.types ?? [];
  const typeId = draft.value.typeId || (types[0]?.id ?? '');
  const submit = () =>
    draft.submit(createEventSchema.pick({ title: true }), async ({ title }) => {
      const { id } = await api<{ id: string }>('/admin/events', { method: 'POST', body: { title, typeId } });
      void queries.invalidateQueries({ queryKey: ['events'] });
      router.push(`/admin/tedbirler/${id}`);
    });
  return (
    <Modal trigger={<Button>{t('create')}</Button>} title={t('create')} text={t('createText')} open={open} onOpenChange={setOpen}>
      <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Field label={t('title')} autoComplete="off" value={draft.value.title.az} onChange={(event) => draft.set({ title: { ...EMPTY_TEXT, az: event.target.value } })} error={draft.errors['title.az']} />
        <SelectField label={t('type')} value={typeId} onChange={(event) => draft.set({ typeId: event.target.value })}>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</SelectField>
        {(draft.failure || options.isError) && <Notice tone="bad">{draft.failure ?? t('optionsError')}</Notice>}
        <Button type="submit" loading={draft.busy} disabled={!types.length}>{t('continue')}</Button>
      </form>
    </Modal>
  );
}

export function Events() {
  const t = useTranslations('adminEvents');
  const me = useCurrentUser();
  const { dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const params = useSearchParams();
  const query = params.toString();
  const state = params.get('state') ?? '';
  const events = useQuery({ queryKey: ['events', query], queryFn: () => api<Paged<AdminEventRow>>(`/admin/events?${query}`), placeholderData: keepPreviousData });
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    for (const [name, value] of Object.entries(changes)) if (value) next.set(name, value); else next.delete(name);
    router.replace(`/admin/tedbirler?${next}`, { scroll: false });
  };
  const restore = async (id: string) => {
    await api(`/admin/events/${id}/restore`, { method: 'POST' });
    await queries.invalidateQueries({ queryKey: ['events'] });
  };
  const trash = state === 'trash';
  return (
    <>
      <PageHead title={t('list')}>{me.permissions.includes('event.edit') && <CreateEvent />}</PageHead>
      <form className="mb-6 grid items-end gap-4 sm:grid-cols-[1fr_14rem_auto]" onSubmit={(event) => { event.preventDefault(); update({ q: String(new FormData(event.currentTarget).get('q')).trim() }); }}>
        <Field key={params.get('q')} label={t('search')} name="q" type="search" defaultValue={params.get('q') ?? ''} />
        <SelectField label={t('state')} value={state} onChange={(event) => update({ state: event.target.value })}><option value="">{t('all')}</option>{EVENT_STATES.map((item) => <option key={item} value={item}>{t(`states.${item}`)}</option>)}</SelectField>
        <Button type="submit" variant="secondary">{t('find')}</Button>
      </form>
      {trash && <p className="mb-4 text-muted">{t('trashText', { days: TRASH_DAYS })}</p>}
      <Loadable query={events}>
        {(data) => (
          <>
            <p role="status" className="mb-2 text-muted">{t('count', { count: data.total })}</p>
            {!data.items.length ? <Empty title={query ? t('notFound') : t('empty')} text={query ? t('notFoundText') : t('emptyText')} /> : (
              <Table label={t('list')} head={[t('title'), t('when'), t('venue'), t('state')]} className="min-w-[46rem]">
                {data.items.map((row) => (
                  <tr key={row.id} className="border-b border-line">
                    <th scope="row" className="max-w-md py-2 pr-4 font-normal">{trash ? <span className="font-semibold">{row.title}</span> : <Link href={`/admin/tedbirler/${row.id}`} className="inline-flex min-h-11 flex-col justify-center hover:underline"><span className="font-semibold">{row.title}</span><span className="text-muted">{row.type}</span></Link>}</th>
                    <td className="pr-4">{row.startsAt ? dateTime(row.startsAt) : <span className="text-muted">{t('noDate')}</span>}</td>
                    <td className="pr-4">{row.venue ?? <span className="text-muted">{t('noVenue')}</span>}</td>
                    <td className="py-2">{trash ? (me.permissions.includes('event.delete') && <Confirm label={t('restore')} title={t('restoreTitle')} text={t('restoreText')} action={() => restore(row.id)} />) : <><EventStatus value={row.state} />{row.state === 'scheduled' && row.publishAt && <span className="block text-sm text-muted">{dateTime(row.publishAt)}</span>}</>}</td>
                  </tr>
                ))}
              </Table>
            )}
            <Pager data={data} onPage={(page) => update({ page: String(page) })} />
          </>
        )}
      </Loadable>
    </>
  );
}
