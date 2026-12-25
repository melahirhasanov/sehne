'use client';

import { AUDIT_ACTIONS, type AuditAction, type AuditRow, type Paged } from '@sehne/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useLabels } from '@/lib/use-labels';
import { PageHead } from '../shell';
import { SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';

export function AuditTable({ userId, action }: { userId?: string; action?: AuditAction }) {
  const t = useTranslations('audit');
  const labels = useLabels();
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), ...(userId && { userId }), ...(action && { action }) }).toString();
  const query = useQuery({ queryKey: ['audit', params], queryFn: () => api<Paged<AuditRow>>(`/admin/audit?${params}`), placeholderData: keepPreviousData });
  const roleName = (row: AuditRow) => (row.action === 'role.permissions_changed' ? labels.value(row.target) : row.target);
  return (
    <Loadable query={query}>
      {(data) => !data.items.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
        <>
          <Table label={t('title')} head={[t('when'), t('who'), t('what'), t('change')]} className="min-w-[52rem]">
            {data.items.map((row) => {
              const [before, after] = [labels.value(row.before), labels.value(row.after)];
              return (
                <tr key={row.id} className="border-b border-line align-top">
                  <td className="py-3 pr-4 whitespace-nowrap">{labels.dateTime(row.at)}</td>
                  <td className="py-3 pr-4 font-medium">{row.actor?.name ?? t('system')}<span className="block font-normal text-muted">{row.ip}</span></td>
                  <td className="py-3 pr-4">{labels.action(row.action)}{row.target && row.target !== row.actor?.name && <span className="block text-muted">{roleName(row)}</span>}</td>
                  <td className="max-w-md py-3 break-words">{before && <span className="block"><span className="text-muted">{t('before')}</span> {before}</span>}{after && <span className="block"><span className="text-muted">{t('after')}</span> {after}</span>}</td>
                </tr>
              );
            })}
          </Table>
          <Pager data={data} onPage={setPage} />
        </>
      )}
    </Loadable>
  );
}

export function Audit() {
  const t = useTranslations('audit');
  const { action: label } = useLabels();
  const [action, setAction] = useState<AuditAction | ''>('');
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <div className="mb-6 max-w-sm"><SelectField label={t('filter')} value={action} onChange={(event) => setAction(event.target.value as AuditAction | '')}><option value="">{t('all')}</option>{AUDIT_ACTIONS.map((item) => <option key={item} value={item}>{label(item)}</option>)}</SelectField></div>
      <AuditTable key={action} action={action || undefined} />
    </>
  );
}
