'use client';

import { type FinanceReport, formatAzn, type GroupFee, type GroupFeeInput, groupFeeSchema, INVOICE_STATES, type InvoicePage, type InvoiceRow } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, download } from '@/lib/api';
import { bakuDay } from '@/lib/baku-date';
import { messageOf } from '@/lib/form';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { InvoiceTag, useMonth } from '../cabinet/invoices';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Choice } from '../ui/choice';
import { Confirm } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { MoneyField } from '../ui/money-field';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';
import { BackLink, SaveBar } from './form-parts';
import { MoneyChart } from './money-chart';

const lastMonths = (count: number) => {
  const [year, month] = bakuDay(Date.now()).split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, index) => new Date(Date.UTC(year, month - 1 - index, 1)).toISOString().slice(0, 7));
};
const line = 'nums border-b border-line';

export function ExcelButton({ path, name }: { path: string; name: string }) {
  const t = useTranslations('adminFinance');
  const [error, setError] = useState<string | null>(null);
  return <div className="grid gap-2"><Button variant="secondary" onClick={() => { setError(null); void download(path, name).catch((reason: unknown) => setError(messageOf(reason))); }}>{t('excel')}</Button>{error && <Notice tone="bad">{error}</Notice>}</div>;
}

export function Finance() {
  const t = useTranslations('adminFinance');
  const name = useMonth();
  const [months] = useState(() => lastMonths(24));
  const [{ month, demo }, setFilter] = useState({ month: months[0]!, demo: false });
  const params = new URLSearchParams({ month, demo: demo ? '1' : '0' }).toString();
  const query = useQuery({ queryKey: ['finance', params], queryFn: () => api<FinanceReport>(`/admin/finance?${params}`), placeholderData: keepPreviousData, staleTime: 0 });
  const figure = (label: string, value: string, note?: string) => <div className="border-b border-line py-4"><dt>{label}</dt><dd><span className="display nums block text-4xl">{value}</span>{note && <span className="text-muted">{note}</span>}</dd></div>;
  return (
    <>
      <PageHead title={t('title')}><div className="flex flex-wrap gap-3"><Button asChild variant="secondary"><Link href="/admin/maliyye/hesablar">{t('invoices')}</Link></Button><ExcelButton path={`/admin/finance.xlsx?${params}`} name={`maliyye-${month}.xlsx`} /></div></PageHead>
      <div className="mb-8 flex flex-wrap items-end gap-6">
        <SelectField label={t('month')} value={month} onChange={(event) => setFilter({ month: event.target.value, demo })}>{months.map((item) => <option key={item} value={item}>{name(item)}</option>)}</SelectField>
        <Choice legend={t('money')} name="money" value={demo ? 'demo' : 'real'} onChange={(value) => setFilter({ month, demo: value === 'demo' })} options={[{ value: 'real', label: t('real') }, { value: 'demo', label: t('demo') }]} />
      </div>
      <Loadable query={query}>
        {(data) => (
          <>
            {data.demo ? <Notice className="mb-6">{t('demoText')}</Notice> : data.other && <Notice className="mb-6">{t('otherDemo')}</Notice>}
            <dl className="mb-10 grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-4">{figure(t('tickets'), formatAzn(data.tickets))}{figure(t('courses'), formatAzn(data.courses))}{figure(t('refunds'), formatAzn(data.refunds))}{figure(t('debt'), formatAzn(data.debt.total), t('debtors', { count: data.debt.students }))}</dl>
            <Section title={t('chart')}>{data.months.some((row) => row.tickets || row.courses || row.refunds) ? <MoneyChart months={data.months} /> : <p className="text-muted">{t('noMoney')}</p>}</Section>
            <Section title={t('byEvent')}>{data.events.length ? <Table label={t('byEvent')} head={[t('event'), t('ticketCount'), t('amount')]} className="min-w-[28rem]">{data.events.map((row) => <tr key={row.id} className={line}><th scope="row" className="py-3 pr-4 font-medium">{row.title}</th><td className="pr-4">{row.tickets}</td><td>{formatAzn(row.amount)}</td></tr>)}</Table> : <p className="text-muted">{t('noEvents')}</p>}</Section>
            <Section title={t('byGroup')} text={t('byGroupText')}>{data.groups.length ? <Table label={t('byGroup')} head={[t('group'), t('billed'), t('paid'), t('left')]} className="min-w-[32rem]">{data.groups.map((row) => <tr key={row.id} className={line}><th scope="row" className="py-3 pr-4 font-medium">{row.course}, {row.name}</th><td className="pr-4">{formatAzn(row.billed)}</td><td className="pr-4">{formatAzn(row.paid)}</td><td className={row.billed > row.paid ? 'font-semibold' : undefined}>{formatAzn(row.billed - row.paid)}</td></tr>)}</Table> : <p className="text-muted">{t('noGroups')}</p>}</Section>
            <Section title={t('byTeacher')} text={t('byTeacherText')}>{data.teachers.length ? <Table label={t('byTeacher')} head={[t('teacher'), t('lessons'), t('amount')]} className="min-w-[28rem]">{data.teachers.map((row) => <tr key={row.id} className={line}><th scope="row" className="py-3 pr-4 font-medium">{row.name}</th><td className="pr-4">{row.lessons}</td><td>{formatAzn(row.amount)}</td></tr>)}</Table> : <p className="text-muted">{t('noTeachers')}</p>}</Section>
          </>
        )}
      </Loadable>
    </>
  );
}

function InvoiceLine({ row, reload }: { row: InvoiceRow; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminFinance');
  const me = useCurrentUser();
  const month = useMonth();
  const { day } = useDates();
  const act = (action: string) => async () => { await api(`/admin/invoices/${row.id}/${action}`, { method: 'POST' }); await reload(); };
  const values = { name: row.student.name, amount: formatAzn(row.amount), month: month(row.period) };
  return (
    <li className="grid items-center gap-x-8 gap-y-3 border-b border-line py-4 lg:grid-cols-[1fr_auto]">
      <div className="min-w-0"><p className="flex flex-wrap items-baseline gap-x-4 text-lg"><span className="font-semibold break-words">{row.student.name}</span><span className="nums font-semibold">{formatAzn(row.amount)}</span><InvoiceTag state={row.state} /></p><p className="text-muted">{row.course}, {row.group.name}. {month(row.period)}. {row.number}</p><p className="text-muted">{row.paidAt ? `${t(row.method === 'cash' ? 'paidCash' : 'paidCard', { date: day(row.paidAt) })}${row.demo ? `. ${t('demo')}` : ''}` : row.state !== 'cancelled' && t('due', { date: day(row.dueOn) })}</p></div>
      {me.permissions.includes('finance.manage') && row.state !== 'cancelled' && <div className="flex flex-wrap gap-3">{row.state === 'paid' ? <Confirm label={t('refund')} title={t('refundTitle')} text={t(row.method === 'cash' ? 'refundCashText' : 'refundText', values)} action={act('refund')} /> : <><Confirm label={t('cash')} title={t('cashTitle')} text={t('cashText', values)} action={act('cash')} /><Confirm label={t('cancel')} title={t('cancelTitle')} text={t('cancelText', values)} action={act('cancel')} /></>}</div>}
    </li>
  );
}

export function InvoicesAdmin() {
  const t = useTranslations('adminFinance');
  const states = useTranslations('invoices');
  const router = useRouter();
  const queries = useQueryClient();
  const search = useSearchParams();
  const [q, state, page] = [search.get('q') ?? '', search.get('state') ?? '', search.get('page') ?? '1'];
  const update = (changes: Record<string, string>) => router.replace(`/admin/maliyye/hesablar?${new URLSearchParams(Object.entries({ q, state, ...changes }).filter(([, value]) => value))}`, { scroll: false });
  const params = new URLSearchParams(Object.entries({ q, state, page }).filter(([, value]) => value)).toString();
  const query = useQuery({ queryKey: ['invoices', params], queryFn: () => api<InvoicePage>(`/admin/invoices?${params}`), placeholderData: keepPreviousData, staleTime: 0 });
  const reload = () => Promise.all([['invoices'], ['finance']].map((queryKey) => queries.invalidateQueries({ queryKey })));
  return (
    <>
      <BackLink href="/admin/maliyye">{t('title')}</BackLink>
      <PageHead title={t('invoices')} text={t('invoicesText')} />
      <form className="mb-6 grid max-w-3xl items-end gap-4 sm:grid-cols-[1fr_14rem_auto]" onSubmit={(event) => { event.preventDefault(); update({ q: String(new FormData(event.currentTarget).get('q')).trim() }); }}>
        <Field key={q} label={t('search')} name="q" type="search" maxLength={100} defaultValue={q} />
        <SelectField label={t('state')} value={state} onChange={(event) => update({ state: event.target.value })}><option value="">{t('all')}</option>{INVOICE_STATES.map((item) => <option key={item} value={item}>{states(`states.${item}`)}</option>)}</SelectField>
        <Button type="submit" variant="secondary">{t('find')}</Button>
      </form>
      <Loadable query={query}>
        {(data) => !data.total ? <Empty title={t(q || state ? 'notFound' : 'noInvoices')} text={t(q || state ? 'notFoundText' : 'noInvoicesText')} /> : (
          <><p role="status" className="mb-3 text-muted">{t('found', { count: data.total, debt: formatAzn(data.debt) })}</p><ul className="border-t border-line">{data.items.map((row) => <InvoiceLine key={row.id} row={row} reload={reload} />)}</ul><Pager data={data} onPage={(next) => update({ page: String(next) })} /></>
        )}
      </Loadable>
    </>
  );
}

function FeeForm({ id, data, reload }: { id: string; data: GroupFee; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminFinance');
  const [done, setDone] = useState<string | null>(null);
  const { value, set, errors, ...draft } = useDraft<GroupFeeInput>({ monthlyFee: data.monthlyFee, feeDay: data.feeDay, students: data.students.map(({ id: student, fee }) => ({ id: student, fee })), teachers: data.teachers.map(({ id: teacher, lessonFee }) => ({ id: teacher, lessonFee })) });
  const save = async () => {
    setDone(null);
    if (!(await draft.submit(groupFeeSchema, async (body) => { await api(`/admin/groups/${id}/fee`, { method: 'PUT', body }); await reload(); setDone(t('feeSaved')); }))) focusFirstError();
  };
  const student = (index: number, fee: number | null) => set({ students: value.students.map((row, position) => (position === index ? { ...row, fee } : row)) });
  return (
    <>
      <Section title={t('fee')} text={t('feeText')}>
        <div className="grid gap-5 sm:max-w-md">
          <Check checked={value.monthlyFee !== null} onChange={(event) => set({ monthlyFee: event.target.checked ? 5000 : null })}>{t('feeOn')}</Check>
          {value.monthlyFee !== null && <><MoneyField label={t('monthly')} value={value.monthlyFee} error={errors.monthlyFee} onChange={(monthlyFee) => set({ monthlyFee })} /><NumberField label={t('feeDay')} hint={t('feeDayHint')} value={value.feeDay} error={errors.feeDay} onChange={(feeDay) => set({ feeDay: feeDay ?? NaN })} /></>}
        </div>
      </Section>
      {value.monthlyFee !== null && (
        <Section title={t('students')} text={t('studentsText')}>
          {data.students.length ? <ul className="border-t border-line">{data.students.map((person, index) => { const fee = value.students[index]!.fee; return <li key={person.id} className="grid items-center gap-x-6 gap-y-2 border-b border-line py-3 sm:grid-cols-[1fr_auto_12rem]"><span className="font-semibold break-words">{person.name}</span><Check checked={fee !== null} aria-label={t('ownFeeNamed', { name: person.name })} onChange={(event) => student(index, event.target.checked ? value.monthlyFee : null)}>{t('ownFee')}</Check>{fee === null ? <span className="nums text-muted">{Number.isFinite(value.monthlyFee) && formatAzn(value.monthlyFee!)}</span> : <MoneyField label={t('amount')} value={fee} error={errors[`students.${index}.fee`]} onChange={(next) => student(index, next)} />}</li>; })}</ul> : <p className="text-muted">{t('noStudents')}</p>}
        </Section>
      )}
      <Section title={t('teacherFee')} text={t('teacherFeeText')}>
        {data.teachers.length ? <div className="grid gap-5 sm:max-w-md">{data.teachers.map((person, index) => <MoneyField key={person.id} label={t('perLesson', { name: person.name })} value={value.teachers[index]!.lessonFee} error={errors[`teachers.${index}.lessonFee`]} onChange={(lessonFee) => set({ teachers: value.teachers.map((row, position) => (position === index ? { ...row, lessonFee } : row)) })} />)}</div> : <p className="text-muted">{t('noTeacher')}</p>}
      </Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function GroupFeePage({ courseId, id }: { courseId: string; id: string }) {
  const t = useTranslations('adminFinance');
  const query = useQuery({ queryKey: ['group-fee', id], queryFn: () => api<GroupFee>(`/admin/groups/${id}/fee`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  const me = useCurrentUser();
  return <>{me.permissions.includes('course.edit') && <BackLink href={`/admin/kurslar/${courseId}/qrup/${id}`}>{t('toGroup')}</BackLink>}<Loadable query={query}>{(data) => <><PageHead title={t('feeOf', { name: data.group.name })} /><FeeForm id={id} data={data} reload={query.refetch} /></>}</Loadable></>;
}
