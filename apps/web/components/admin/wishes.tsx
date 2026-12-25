'use client';

import { type AdminWish, type AdminWishes, wishEditSchema, type WishStatus } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useDraft } from '@/lib/use-draft';
import { Act } from '../room/panels';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Modal } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';

type Edit = { name: string; status: WishStatus; speakerId: string | null };
const inputOf = (row: AdminWish): Edit => ({ name: row.name, status: row.status, speakerId: row.speaker?.id ?? null });
function Editor({ row, guests, save }: { row: AdminWish; guests: AdminWishes['guests']; save: (body: Edit) => Promise<unknown> }) {
  const t = useTranslations('adminWishes');
  const [open, setOpen] = useState(false);
  const { value, set, errors, ...draft } = useDraft(inputOf(row));
  return (
    <Modal trigger={<Button variant="secondary" aria-label={t('editNamed', { name: row.name })}>{t('edit')}</Button>} title={t('editTitle')} text={t('editText')} open={open} onOpenChange={setOpen}>
      <Field label={t('name')} maxLength={80} value={value.name} error={errors.name} onChange={(event) => set({ name: event.target.value })} />
      <SelectField label={t('guest')} value={value.speakerId ?? ''} onChange={(event) => set({ speakerId: event.target.value || null })}><option value="">{t('noGuest')}</option>{guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}</SelectField>
      <p className="text-muted">{t('guestText')}</p>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void draft.submit(wishEditSchema, save).then((ok) => ok && setOpen(false))}>{t('save')}</Button>
    </Modal>
  );
}

export function WishesAdmin() {
  const t = useTranslations('adminWishes');
  const query = useQuery({ queryKey: ['admin-wishes'], queryFn: () => api<AdminWishes>('/admin/wishes'), staleTime: 0 });
  const save = (row: AdminWish) => async (body: Edit) => { await api(`/admin/wishes/${row.id}`, { method: 'PUT', body }); await query.refetch(); };
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Loadable query={query}>
        {(data) => !data.items.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <ul className="border-t border-line">
            {data.items.toSorted((a, b) => Number(b.status === 'WAITING') - Number(a.status === 'WAITING')).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line py-4">
                <div className="min-w-0"><p className="text-lg font-semibold break-words">{row.name}</p><p className={row.status === 'WAITING' ? 'font-medium text-warn' : 'text-muted'}>{t(`statuses.${row.status}`)}</p><p className="nums text-muted">{t('votes', { count: row.votes })}. {t('emails', { count: row.emails })}{row.speaker && `. ${t('linked', { name: row.speaker.name })}`}</p></div>
                <div className="flex flex-wrap gap-3">{row.status !== 'SHOWN' && <Act variant="primary" run={() => save(row)({ ...inputOf(row), status: 'SHOWN' })}>{t('show')}</Act>}{row.status !== 'HIDDEN' && <Act run={() => save(row)({ ...inputOf(row), status: 'HIDDEN' })}>{t('hide')}</Act>}<Editor key={JSON.stringify(row)} row={row} guests={data.guests} save={save(row)} /></div>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </>
  );
}
