'use client';

import { formatAzn, type InvoiceRow, type InvoiceState, type MyInvoices } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, CircleAlert, Clock, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useDates } from '@/lib/use-dates';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';

const LOOK: Record<InvoiceState, [typeof Check, string]> = { open: [Clock, ''], overdue: [CircleAlert, 'text-bad'], paid: [Check, 'text-good'], cancelled: [Minus, 'text-muted'] };
export function InvoiceTag({ state }: { state: InvoiceState }) {
  const t = useTranslations('invoices');
  const [Icon, style] = LOOK[state];
  return <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${style}`}><Icon aria-hidden className="size-4 shrink-0" />{t(`states.${state}`)}</span>;
}
/** "2026-01" → "Yanvar 2026" */
export function useMonth() {
  const t = useTranslations('monthNames');
  return (month: string) => `${t(String(Number(month.slice(5, 7))) as '1')} ${month.slice(0, 4)}`;
}

function Line({ row, many }: { row: InvoiceRow; many: boolean }) {
  const t = useTranslations('invoices');
  const month = useMonth();
  const { day } = useDates();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>(`/my/invoices/${row.id}/pay`, { method: 'POST' });
      window.location.assign(url);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  const due = row.state === 'open' || row.state === 'overdue';
  return (
    <li className="grid items-center gap-x-8 gap-y-3 border-b border-line py-4 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0"><p className="text-lg font-semibold break-words">{month(row.period)}: {row.course}</p><p className="text-muted">{[many && row.student.name, row.group.name, row.number].filter(Boolean).join(', ')}</p><p className="mt-1 flex flex-wrap gap-x-4"><InvoiceTag state={row.state} />{due && <span>{t('due', { date: day(row.dueOn) })}</span>}{row.paidAt && <span className="text-muted">{t(row.method === 'cash' ? 'paidCash' : 'paidOn', { date: day(row.paidAt) })}{row.demo && `. ${t('demo')}`}</span>}</p></div>
      <div className="flex flex-wrap items-center gap-5"><p className="nums text-2xl font-semibold">{formatAzn(row.amount)}</p>{due && <Button loading={busy} aria-label={t('payNamed', { name: `${month(row.period)}, ${row.course}` })} onClick={() => void pay()}>{t('pay')}</Button>}</div>
      {error && <Notice tone="bad" className="sm:col-span-2">{error}</Notice>}
    </li>
  );
}

export function Invoices() {
  const t = useTranslations('invoices');
  const query = useQuery({ queryKey: ['my-invoices'], queryFn: () => api<MyInvoices>('/my/invoices'), staleTime: 0 });
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Loadable query={query}>
        {({ items, debt }) => !items.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <>
            {debt > 0 && <p className="mb-6 flex flex-wrap items-baseline gap-x-4"><span className="text-lg">{t('debt')}</span><span className="display nums text-5xl">{formatAzn(debt)}</span></p>}
            <ul className="border-t border-line">{items.map((row) => <Line key={row.id} row={row} many={new Set(items.map((item) => item.student.id)).size > 1} />)}</ul>
            <p className="mt-6 max-w-[65ch] text-muted">{t('demoText')}</p>
          </>
        )}
      </Loadable>
    </>
  );
}
