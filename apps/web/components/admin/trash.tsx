'use client';

import type { TrashRow } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { Act } from '../room/panels';
import { PageHead } from '../shell';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';

export function Trash() {
  const t = useTranslations('adminTrash');
  const { day } = useDates();
  const queries = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['trash'], queryFn: () => api<TrashRow[]>('/admin/trash'), staleTime: 0 });
  // Bərpa olunan sətir öz siyahısında da görünməlidir.
  const restore = async (row: TrashRow) => { setDone(null); await api(`/admin/trash/${row.type}/${row.id}/restore`, { method: 'POST' }); await queries.invalidateQueries(); setDone(t('restored', { name: row.name })); };
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      {done && <Notice tone="good" className="mb-6">{done}</Notice>}
      <Loadable query={query}>
        {(rows) => !rows.length ? <Empty title={t('empty')} text={t('emptyText')} /> : <ul className="border-t border-line">{rows.map((row) => <li key={`${row.type}${row.id}`} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line py-4"><div className="min-w-0"><p className="text-lg font-semibold break-words">{row.name}</p><p className="text-muted">{t(`types.${row.type}`)}. {t('deleted', { date: day(row.deletedAt), name: row.author || t('nobody') })}. {t('until', { date: day(row.until) })}</p></div><Act run={() => restore(row)}>{t('restore')}</Act></li>)}</ul>}
      </Loadable>
    </>
  );
}
