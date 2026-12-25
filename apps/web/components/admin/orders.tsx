'use client';

import { type AdminOrder, type AdminOrders, formatAzn, type MoneyTotals, ORDER_STATUSES, type OrderStatus } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, Clock, Hourglass, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Confirm, Modal } from '../ui/confirm';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';
import { BackLink } from './form-parts';

const LOOK: Record<OrderStatus, { icon: typeof Check; color: string }> = {
  PENDING: { icon: Clock, color: 'text-warn' },
  REVIEW: { icon: Hourglass, color: 'text-warn' },
  PAID: { icon: Check, color: 'text-good' },
  EXPIRED: { icon: Clock, color: 'text-muted' },
  CANCELLED: { icon: Ban, color: 'text-muted' },
  REJECTED: { icon: Ban, color: 'text-bad' },
  REFUNDED: { icon: Undo2, color: 'text-muted' },
};
function Status({ value }: { value: OrderStatus }) {
  const t = useTranslations('adminOrders.statuses');
  const { icon: Icon, color } = LOOK[value];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${color}`}><Icon aria-hidden className="size-4" />{t(value)}</span>;
}

/** Sınaq gəliri real gəlirlə heç vaxt toplanmır. */
function Money({ money }: { money: AdminOrders['money'] }) {
  const t = useTranslations('adminOrders');
  const line = (label: string, value: MoneyTotals) => <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-3"><dt className="font-medium">{label}</dt><dd className="nums"><span className="text-xl font-semibold">{formatAzn(value.paid - value.refunded)}</span> <span className="text-muted">({t('moneyLine', { paid: formatAzn(value.paid), refunded: formatAzn(value.refunded) })})</span></dd></div>;
  return <div className="mb-6"><dl className="border-t border-line">{line(t('realMoney'), money.real)}{line(t('demoMoney'), money.demo)}</dl><p className="mt-2 text-sm text-muted">{t('moneyText')}</p></div>;
}

export function Orders() {
  const t = useTranslations('adminOrders');
  const { dateTime } = useLabels();
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();
  const orders = useQuery({ queryKey: ['orders', query], queryFn: () => api<AdminOrders>(`/admin/orders?${query}`), placeholderData: keepPreviousData });
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    for (const [name, value] of Object.entries(changes)) if (value) next.set(name, value); else next.delete(name);
    router.replace(`/admin/sifarisler?${next}`, { scroll: false });
  };
  const filter = params.get('refund') ? 'refund' : (params.get('status') ?? '');
  return (
    <>
      <PageHead title={t('list')} />
      <form className="mb-6 grid items-end gap-4 sm:grid-cols-[1fr_16rem_auto]" onSubmit={(event) => { event.preventDefault(); update({ q: String(new FormData(event.currentTarget).get('q')).trim() }); }}>
        <Field key={params.get('q')} label={t('search')} name="q" type="search" defaultValue={params.get('q') ?? ''} />
        <SelectField label={t('status')} value={filter} onChange={({ target: { value } }) => update({ status: value === 'refund' ? '' : value, refund: value === 'refund' ? 'requested' : '' })}><option value="">{t('all')}</option><option value="refund">{t('refundOnly')}</option>{ORDER_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}</SelectField>
        <Button type="submit" variant="secondary">{t('find')}</Button>
      </form>
      <Loadable query={orders}>
        {(data) => (
          <>
            <Money money={data.money} />
            <p role="status" className="mb-2 text-muted">{t('count', { count: data.total })}</p>
            {!data.items.length ? <Empty title={query ? t('notFound') : t('empty')} text={query ? t('notFoundText') : t('emptyText')} /> : (
              <Table label={t('list')} head={[t('number'), t('buyer'), t('event'), t('total'), t('status')]} className="min-w-[56rem]">
                {data.items.map((row) => (
                  <tr key={row.id} className="border-b border-line">
                    <th scope="row" className="py-2 pr-4 font-normal"><Link href={`/admin/sifarisler/${row.id}`} className="nums inline-flex min-h-11 flex-col justify-center hover:underline"><span className="font-semibold">{row.number}</span><span className="text-muted">{dateTime(row.createdAt)}</span></Link></th>
                    <td className="max-w-60 pr-4 break-words">{row.name}<br /><span className="text-muted">{row.email}</span></td><td className="max-w-60 pr-4">{row.event}<br /><span className="text-muted">{t('tickets', { count: row.tickets })}</span></td>
                    <td className="pr-4">{formatAzn(row.total)}{row.isDemo && <><br /><span className="text-muted">{t('demo')}</span></>}</td><td><Status value={row.status} />{row.refundRequested && <span className="block font-medium text-warn">{t('refundWaiting')}</span>}</td>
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

function ReasonDialog({ label, title, text, send }: { label: string; title: string; text: string; send: (reason: string) => Promise<unknown> }) {
  const t = useTranslations('adminOrders');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await send(reason);
      setOpen(false);
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal trigger={<Button variant="secondary">{label}</Button>} title={title} text={text} open={open} onOpenChange={setOpen}>
      <TextField label={t('reason')} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      {failure && <Notice tone="bad">{failure}</Notice>}
      <Button loading={busy} onClick={() => void run()}>{label}</Button>
    </Modal>
  );
}

function Detail({ data, reload }: { data: AdminOrder; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminOrders');
  const me = useCurrentUser();
  const { dateTime } = useLabels();
  const [message, setMessage] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [manage, refund] = [me.permissions.includes('order.manage'), me.permissions.includes('payment.refund')];
  const act = async (path: string, body?: object, text = t('done')) => {
    await api(path, { method: 'POST', body });
    setPicked([]);
    await reload();
    setMessage(text);
  };
  const row = (name: string, value: ReactNode) => <div className="flex justify-between gap-6 border-b border-line py-3"><dt className="text-muted">{name}</dt><dd className="nums min-w-0 text-right font-medium break-words">{value}</dd></div>;
  const free = data.tickets.filter((ticket) => !ticket.cancelled && !ticket.checkedInAt && (ticket.refund === null || ticket.refund === 'REJECTED'));
  const chosen = free.filter((ticket) => picked.includes(ticket.id));
  const amount = chosen.reduce((sum, ticket) => sum + ticket.price, 0);
  return (
    <>
      <PageHead title={t('title', { number: data.number })} text={`${data.name}, ${data.email}`}><Status value={data.status} /></PageHead>
      <div role="status" className="mb-6 empty:hidden">{message && <p className="border border-good px-4 py-3 font-medium text-good">{message}</p>}</div>
      {data.status === 'REVIEW' && manage && (
        <Section title={t('review')} text={t('reviewText')}>
          <div className="flex flex-wrap gap-3">
            <Confirm label={t('approve')} title={t('approveTitle')} text={t('approveText', { name: data.name, count: data.items.reduce((sum, item) => sum + item.quantity, 0) })} action={() => act(`/admin/orders/${data.id}/approve`)} />
            <ReasonDialog label={t('reject')} title={t('rejectTitle')} text={t('rejectText')} send={(reason) => act(`/admin/orders/${data.id}/reject`, { reason })} />
          </div>
        </Section>
      )}
      <Section title={t('details')}>
        <dl className="max-w-xl border-t border-line">
          {row(t('event'), me.permissions.includes('event.read') ? <Link href={`/admin/tedbirler/${data.event.id}`} className="underline underline-offset-4 hover:no-underline">{data.event.title}</Link> : data.event.title)}
          {row(t('created'), dateTime(data.createdAt))}
          {data.items.map((item, index) => <div key={index}>{row(`${item.name} × ${item.quantity}`, formatAzn(item.price * item.quantity))}</div>)}
          {data.discount > 0 && row(data.promo ? `${t('discount')} (${data.promo})` : t('discount'), formatAzn(-data.discount))}
          {row(t('total'), `${formatAzn(data.total)}${data.isDemo ? `, ${t('demo')}` : ''}`)}
        </dl>
        {data.status === 'PENDING' && data.expiresAt && <p className="mt-4">{t('until', { date: dateTime(data.expiresAt) })}</p>}
      </Section>
      {data.answers.length > 0 && <Section title={t('answers')}><dl className="max-w-xl border-t border-line">{data.answers.map((item, index) => <div key={index} className="border-b border-line py-3"><dt className="text-muted">{item.label}</dt><dd className="font-medium break-words whitespace-pre-line">{item.answer}</dd></div>)}</dl></Section>}
      {data.tickets.length > 0 && (
        <Section title={t('ticketList')}>
          <Table label={t('ticketList')} head={[t('holder'), t('type'), t('total'), t('state')]}>
            {data.tickets.map((ticket) => <tr key={ticket.id} className="border-b border-line"><th scope="row" className="py-2 pr-4 font-normal"><span className="font-semibold">{ticket.holder}</span><br /><span className="text-muted">{ticket.email}</span></th><td className="pr-4">{ticket.type}</td><td className="pr-4">{formatAzn(ticket.price)}</td><td>{ticket.cancelled ? t('cancelled') : ticket.checkedInAt ? t('entered', { date: dateTime(ticket.checkedInAt) }) : t('valid')}{ticket.refund && <span className="block text-muted">{t(`refundStatus.${ticket.refund}`)}</span>}</td></tr>)}
          </Table>
          {data.status === 'PAID' && manage && <div className="mt-5"><Confirm label={t('resend')} title={t('resendTitle')} text={t('resendText', { email: data.email })} action={() => act(`/admin/orders/${data.id}/resend`, undefined, t('resent'))} /></div>}
        </Section>
      )}
      {(data.refunds.length > 0 || data.status === 'PAID') && (
        <Section title={t('refunds')} text={refund ? t('manualText') : undefined}>
          {!data.refunds.length ? <p className="text-muted">{t('noRefunds')}</p> : (
            <ul className="border-t border-line">
              {data.refunds.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-line py-4">
                  <div className="min-w-0"><p className="font-semibold">{t(`refundStatus.${item.status}`)}</p><p className="nums">{t('refundLine', { amount: formatAzn(item.amount), count: item.tickets })}, {dateTime(item.createdAt)}</p>{item.reason && <p className="text-muted break-words">{item.reason}</p>}</div>
                  {refund && ['REQUESTED', 'FAILED', 'PROCESSING'].includes(item.status) && <div className="flex flex-wrap gap-3"><Confirm label={t('accept')} title={t('acceptTitle', { amount: formatAzn(item.amount) })} text={t('acceptText')} action={() => act(`/admin/refunds/${item.id}/accept`)} />{item.status === 'REQUESTED' && <ReasonDialog label={t('reject')} title={t('rejectRefundTitle')} text={t('rejectRefundText')} send={(reason) => act(`/admin/refunds/${item.id}/reject`, { reason })} />}</div>}
                </li>
              ))}
            </ul>
          )}
          {refund && data.status === 'PAID' && free.length > 0 && (
            <div className="mt-6 grid justify-items-start gap-4">
              <fieldset className="grid w-full max-w-xl"><legend className="mb-1.5 font-medium">{t('pick')}</legend>{free.map((ticket) => <label key={ticket.id} className="flex min-h-12 items-center gap-3 border-t border-line py-2"><input type="checkbox" className="size-5" checked={picked.includes(ticket.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, ticket.id] : picked.filter((id) => id !== ticket.id))} /><span className="min-w-0 flex-1">{ticket.holder}, {ticket.type}</span><span className="nums">{formatAzn(ticket.price)}</span></label>)}</fieldset>
              {chosen.length > 0 && <Confirm label={`${t('manual')}: ${formatAzn(amount)}`} title={t('manualTitle', { count: chosen.length })} text={t('acceptText')} action={() => act(`/admin/orders/${data.id}/refunds`, { ticketIds: chosen.map((ticket) => ticket.id), reason: '' })} />}
            </div>
          )}
        </Section>
      )}
      <Section title={t('payments')}>{!data.payments.length ? <p className="text-muted">{t('noPayments')}</p> : <ul className="max-w-xl border-t border-line">{data.payments.map((item) => <li key={item.reference} className="nums flex flex-wrap justify-between gap-x-6 border-b border-line py-3"><span>{dateTime(item.createdAt)}<br /><span className="text-muted">{item.reference}</span></span><span className="text-right font-medium">{formatAzn(item.amount)}<br />{t(`paymentStatus.${item.status as 'PENDING'}`)}{(item.failure === 'declined' || item.failure === 'insufficient') && `, ${t(`failures.${item.failure}`)}`}</span></li>)}</ul>}</Section>
    </>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const t = useTranslations('adminOrders');
  const queries = useQueryClient();
  const order = useQuery({ queryKey: ['order', id], queryFn: () => api<AdminOrder>(`/admin/orders/${id}`), staleTime: 0 });
  const reload = async () => {
    void queries.invalidateQueries({ queryKey: ['orders'] });
    await order.refetch();
  };
  return <><BackLink href="/admin/sifarisler">{t('back')}</BackLink><Loadable query={order}>{(data) => <Detail data={data} reload={reload} />}</Loadable></>;
}
