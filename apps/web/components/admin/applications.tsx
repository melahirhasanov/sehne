'use client';

import { APPLICATION_STATUSES, type ApplicationRow, type ApplicationStatus, enrollSchema } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useLabels } from '@/lib/use-labels';
import { useDraft } from '@/lib/use-draft';
import { Act } from '../room/panels';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Modal } from '../ui/confirm';
import { SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';

function Accept({ row, reload }: { row: ApplicationRow; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminApplications');
  const [open, setOpen] = useState(false);
  const { value, set, errors, ...draft } = useDraft({ groupId: row.groups[0]?.id ?? '' });
  const send = async () => { if (await draft.submit(enrollSchema, async (body) => { await api(`/admin/applications/${row.id}/accept`, { method: 'POST', body }); await reload(); })) setOpen(false); };
  return (
    <Modal trigger={<Button>{t('accept')}</Button>} title={t('acceptTitle', { name: row.name })} text={t('acceptText', { email: row.email })} open={open} onOpenChange={setOpen}>
      {row.groups.length ? <SelectField label={t('group')} value={value.groupId} error={errors.groupId} onChange={(event) => set({ groupId: event.target.value })}>{row.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</SelectField> : <Notice>{t('noGroups')}</Notice>}
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      {row.groups.length > 0 && <Button loading={draft.busy} onClick={() => void send()}>{t('accept')}</Button>}
    </Modal>
  );
}

export function Applications() {
  const t = useTranslations('adminApplications');
  const { dateTime } = useLabels();
  const [status, setStatus] = useState<ApplicationStatus | ''>('');
  const query = useQuery({ queryKey: ['applications'], queryFn: () => api<ApplicationRow[]>('/admin/applications'), staleTime: 0 });
  const mark = async (row: ApplicationRow, next: ApplicationStatus) => { await api(`/admin/applications/${row.id}/status`, { method: 'PUT', body: { status: next } }); await query.refetch(); };
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline break-all';
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Loadable query={query}>
        {(all) => {
          const rows = all.filter((row) => !status || row.status === status);
          return !all.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
            <>
              <div className="mb-6 max-w-xs"><SelectField label={t('filter')} value={status} onChange={(event) => setStatus(event.target.value as ApplicationStatus | '')}><option value="">{t('all', { count: all.length })}</option>{APPLICATION_STATUSES.map((item) => <option key={item} value={item}>{t(`statuses.${item}`)} ({all.filter((row) => row.status === item).length})</option>)}</SelectField></div>
              {!rows.length ? <p className="text-muted">{t('noneHere')}</p> : (
                <ul className="border-t border-line">
                  {rows.map((row) => (
                    <li key={row.id} className="grid gap-3 border-b border-line py-5">
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-6"><h2 className="text-2xl break-words">{row.name}{row.age !== null && <span className="nums font-body text-lg tracking-normal text-muted [font-stretch:normal]">, {t('age', { count: row.age })}</span>}</h2><p className="font-medium">{t(`statuses.${row.status}`)}</p></div>
                        <p>{row.course.name}</p>
                        <p className="flex flex-wrap gap-x-6"><a className={link} href={`tel:${row.phone.replace(/[^\d+]/g, '')}`}>{row.phone}</a><a className={link} href={`mailto:${row.email}`}>{row.email}</a></p>
                        {row.message && <p className="max-w-[70ch] break-words whitespace-pre-line">{row.message}</p>}
                        <p className="text-muted">{dateTime(row.createdAt)}</p>
                      </div>
                      {row.status !== 'ACCEPTED' && <div className="flex flex-wrap gap-3"><Accept row={row} reload={query.refetch} />{row.status !== 'CONTACTED' && <Act run={() => mark(row, 'CONTACTED')}>{t('contacted')}</Act>}{row.status !== 'REJECTED' && <Act run={() => mark(row, 'REJECTED')}>{t('reject')}</Act>}{row.status === 'REJECTED' && <Act run={() => mark(row, 'NEW')}>{t('reopen')}</Act>}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loadable>
    </>
  );
}
