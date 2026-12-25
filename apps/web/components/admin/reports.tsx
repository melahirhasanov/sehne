'use client';

import type { Reports } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { PageHead, Section } from '../shell';
import { Loadable } from '../ui/loadable';
import { Table } from '../ui/table';
import { ExcelButton } from './finance';

export function ReportsPage() {
  const t = useTranslations('adminReports');
  const { day } = useDates();
  const query = useQuery({ queryKey: ['reports'], queryFn: () => api<Reports>('/admin/reports') });
  const percent = (value: number | null) => (value === null ? t('none') : `${Math.round(value)}%`);
  const line = 'nums border-b border-line';
  return (
    <>
      <PageHead title={t('title')} text={t('text')}><ExcelButton path="/admin/reports.xlsx" name="hesabat.xlsx" /></PageHead>
      <Loadable query={query}>
        {(data) => (
          <>
            <Section title={t('events')} text={t('eventsText')}>{data.events.length ? <Table label={t('events')} head={[t('event'), t('date'), t('sold'), t('came'), t('questions'), t('certificates')]} className="min-w-[46rem]">{data.events.map((row) => <tr key={row.id} className={line}><th scope="row" className="py-3 pr-4 font-medium">{row.title}</th><td className="pr-4 whitespace-nowrap">{day(row.startsAt)}</td><td className="pr-4">{t('of', { count: row.sold, total: row.capacity })}</td><td className="pr-4">{row.came}{row.sold > 0 && ` (${Math.round((row.came / row.sold) * 100)}%)`}</td><td className="pr-4">{row.questions}</td><td>{row.certificates}</td></tr>)}</Table> : <p className="text-muted">{t('noEvents')}</p>}</Section>
            <Section title={t('groups')} text={t('groupsText')}>{data.groups.length ? <Table label={t('groups')} head={[t('group'), t('students'), t('average'), t('attendance'), t('lessons'), t('missing')]} className="min-w-[46rem]">{data.groups.map((row) => <tr key={row.id} className={line}><th scope="row" className="py-3 pr-4 font-medium">{row.course}, {row.name}</th><td className="pr-4">{row.students}</td><td className="pr-4">{percent(row.average)}</td><td className="pr-4">{percent(row.attendance)}</td><td className="pr-4">{row.lessons}</td><td>{row.missing}</td></tr>)}</Table> : <p className="text-muted">{t('noGroups')}</p>}</Section>
          </>
        )}
      </Loadable>
    </>
  );
}
