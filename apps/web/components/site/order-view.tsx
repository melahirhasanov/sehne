'use client';

import { formatAzn, type OrderTicket as Ticket, type OrderView as Order, transferSchema } from '@sehne/shared';
import { Printer, QrCode } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { focusFirstError } from '@/lib/use-draft';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { OrderTicket } from '../stage/order-ticket';
import { Button } from '../ui/button';
import { Field, TextField } from '../ui/field';
import { Notice } from '../ui/notice';
import { DedicationForm } from './dedication-form';
import { HoldTimer } from './hold-timer';
import { OrderSlot } from './order-slot';

const canMove = (ticket: Ticket) => !ticket.cancelled && !ticket.transferred && !ticket.checkedInAt && (ticket.refund === null || ticket.refund === 'REJECTED');

function Transfer({ token, ticket, onDone }: { token: string; ticket: Ticket; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations('tickets');
  const explain = useTicketErrors();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState({ name: '', email: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const parsed = transferSchema.safeParse({ ticketId: ticket.id, ...value });
    const wrong = new Set(parsed.error?.issues.map((issue) => issue.path[0]));
    setErrors({ ...(wrong.has('name') && { name: t('errors.name') }), ...(wrong.has('email') && { email: t('errors.email') }) });
    if (!parsed.success) return focusFirstError();
    setBusy(true);
    setFailure(null);
    try {
      await api(`/orders/${token}/transfer`, { method: 'POST', body: parsed.data });
      await onDone(t('order.transferDone', { email: parsed.data.email }));
    } catch (error) {
      setFailure(explain(error));
      setBusy(false);
    }
  };
  if (!open) return <Button variant="quiet" className="px-0" onClick={() => setOpen(true)}>{t('order.transfer')}</Button>;
  return (
    <div className="grid w-full gap-4 bg-surface p-5">
      <p>{t('order.transferText')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('name')} autoComplete="off" value={value.name} error={errors.name} onChange={(event) => setValue({ ...value, name: event.target.value })} />
        <Field label={t('email')} type="email" autoComplete="off" value={value.email} error={errors.email} onChange={(event) => setValue({ ...value, email: event.target.value })} />
      </div>
      {failure && <Notice tone="bad">{failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button loading={busy} onClick={() => void send()}>{t('order.transferSend')}</Button><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{t('close')}</Button></div>
    </div>
  );
}

function Refund({ token, order, onDone }: { token: string; order: Order; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations('tickets');
  const dates = useDates();
  const explain = useTicketErrors();
  // Pulsuz bilet son tarixdən asılı olmadan ləğv olunur, ödənişli yalnız vaxtında.
  const options = order.tickets.filter((ticket) => canMove(ticket) && (ticket.price === 0 || order.canRefund));
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!options.length || order.status !== 'PAID') return null;
  const chosen = options.filter((ticket) => picked.includes(ticket.id));
  const amount = chosen.reduce((sum, ticket) => sum + ticket.price, 0);
  const free = options.every((ticket) => ticket.price === 0);
  const send = async () => {
    if (!chosen.length) return setFailure(t('order.pickOne'));
    setBusy(true);
    setFailure(null);
    try {
      const { status } = await api<{ status: 'cancelled' | 'requested' }>(`/orders/${token}/refunds`, { method: 'POST', body: { ticketIds: chosen.map((ticket) => ticket.id), reason } });
      await onDone(t(status === 'requested' ? 'order.requested' : 'order.cancelledDone'));
    } catch (error) {
      setFailure(explain(error));
      setBusy(false);
    }
  };
  if (!open) return <Button variant="secondary" className="print:hidden" onClick={() => setOpen(true)}>{t('order.refund')}</Button>;
  return (
    <section className="grid max-w-2xl gap-4 bg-surface p-5 print:hidden">
      <h2 className="text-2xl">{t('order.refund')}</h2>
      <p>{free ? t('order.refundFree') : t('order.refundText')}</p>
      {!free && order.refundUntil && <p className="text-muted">{t('order.refundUntil', { date: `${dates.day(order.refundUntil)}, ${dates.time(order.refundUntil)}` })}</p>}
      <fieldset className="grid">
        <legend className="mb-1.5 font-medium">{t('order.tickets')}</legend>
        {options.map((ticket) => (
          <label key={ticket.id} className="flex min-h-12 items-center gap-3 border-t border-line py-2">
            <input type="checkbox" className="size-5" checked={picked.includes(ticket.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, ticket.id] : picked.filter((id) => id !== ticket.id))} />
            <span className="min-w-0 flex-1">{ticket.type}, {ticket.holder}</span><span className="nums">{ticket.price ? formatAzn(ticket.price) : t('free')}</span>
          </label>
        ))}
      </fieldset>
      {!free && <TextField label={t('order.reason')} rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />}
      {failure && <Notice tone="bad">{failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button loading={busy} onClick={() => void send()}>{amount ? `${t('order.refundSend')}: ${formatAzn(amount)}` : t(free ? 'order.cancelSend' : 'order.refundSend')}</Button><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{t('close')}</Button></div>
    </section>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="flex justify-between gap-6 border-t border-line py-3"><dt className="text-muted">{name}</dt><dd className="nums min-w-0 text-right font-medium break-words">{children}</dd></div>;

export function OrderView({ token, initial }: { token: string; initial: Order }) {
  const t = useTranslations('tickets');
  const signing = useTranslations('signing');
  const locale = useLocale();
  const router = useRouter();
  const dates = useDates();
  const explain = useTicketErrors();
  const [order, setOrder] = useState(initial);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pay' | 'cancel' | null>(null);
  const at = (iso: string) => `${dates.day(iso)}, ${dates.time(iso)}`;
  const load = async () => setOrder(await api<Order>(`/orders/${token}?lang=${locale}`));
  const done = async (text: string) => {
    await load().catch(() => undefined);
    setMessage(text);
  };
  // Ödəniş başlayıbsa, bankın cavabını gözləyirik. Bu səhifəyə qayıtmaq ödəniş sayılmır.
  const waiting = order.status === 'PENDING' && order.payment?.status === 'PENDING';
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void api<Order>(`/orders/${token}?lang=${locale}`).then(setOrder, () => undefined), 4000);
    return () => clearInterval(timer);
  }, [waiting, token, locale]);

  const pay = async () => {
    setBusy('pay');
    setFailure(null);
    try {
      const { url } = await api<{ url: string | null }>(`/orders/${token}/pay`, { method: 'POST' });
      if (url) return router.push(url);
      await load();
    } catch (error) {
      setFailure(explain(error));
      await load().catch(() => undefined);
    }
    setBusy(null);
  };
  const cancel = async () => {
    setBusy('cancel');
    setFailure(null);
    await api(`/orders/${token}/cancel`, { method: 'POST' }).catch((error: unknown) => setFailure(explain(error)));
    await load().catch(() => undefined);
    setBusy(null);
  };
  const { event, status, payment } = order;
  const closed = ['EXPIRED', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(status);
  const paid = order.paidAt !== null;
  const shown = status === 'PAID' && !event.cancelled ? order.tickets.find((ticket) => ticket.code && !ticket.cancelled && !ticket.checkedInAt) : undefined;
  return (
    <>
      <p className="nums text-lg">{t('order.title', { number: order.number })}</p>
      <h1 className="mt-2 max-w-[20ch] text-5xl sm:text-6xl">{t(`order.${status}`)}</h1>
      <p className="mt-4 max-w-[60ch] text-lg">{status === 'PENDING' ? t(order.total ? 'order.PENDINGText' : 'order.freeText') : status === 'REVIEW' || status === 'PAID' ? t(`order.${status}Text`, { email: order.email }) : t(`order.${status}Text`)}</p>
      <p className="mt-6 text-xl"><Link href={`/tedbirler/${event.slug}`} className="font-semibold underline underline-offset-4 hover:no-underline">{event.title}</Link><br />{dates.range(event.startsAt, event.endsAt)}{event.venue && <><br />{event.venue}</>}</p>
      <div className="mt-6 grid justify-items-start gap-4 empty:hidden print:hidden">
        {event.cancelled && status === 'PAID' && <Notice tone="bad">{t('order.eventCancelled')}</Notice>}
        {status === 'PENDING' && order.expiresAt && <HoldTimer until={order.expiresAt} onEnd={() => void load().catch(() => undefined)} />}
        {(status === 'PENDING' || status === 'REVIEW') && (
          <div className="flex flex-wrap gap-3">
            {status === 'PENDING' && <Button loading={busy === 'pay'} disabled={busy !== null} onClick={() => void pay()}>{order.total ? t('bank.pay', { amount: formatAzn(order.total) }) : t('order.confirm')}</Button>}
            <Button variant="secondary" loading={busy === 'cancel'} disabled={busy !== null} onClick={() => void cancel()}>{t('order.giveUp')}</Button>
          </div>
        )}
        {closed && status !== 'REJECTED' && !event.cancelled && <Button asChild><Link href={`/tedbirler/${event.slug}/qeydiyyat`}>{t('order.again')}</Link></Button>}
        {failure && <Notice tone="bad">{failure}</Notice>}
      </div>
      <div role="status" className="mt-4 empty:hidden print:hidden">{message && <p className="border border-good px-4 py-3 font-medium text-good">{message}</p>}</div>
      <div className="mt-10 grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start justify-items-start gap-6">
          {order.signing && !closed && !event.cancelled && <OrderSlot key={order.signing.slot?.id ?? 'none'} token={token} signing={order.signing} need={status === 'PAID' ? 1 : order.items.reduce((sum, item) => sum + item.quantity, 0)} onDone={done} onFail={load} />}
          {shown?.code && <OrderTicket code={shown.code} title={event.title} startsAt={event.startsAt} holder={shown.holder} type={shown.type} />}
          {order.tickets.length > 0 && (
            <section className="w-full">
              <h2 className="mb-4 text-3xl">{t('order.tickets')}</h2>
              <ul className="border-b border-line">
                {order.tickets.map((ticket) => (
                  <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-4">
                    <div className="min-w-0"><p className={`text-xl font-semibold break-words ${ticket.cancelled ? 'line-through' : ''}`}>{ticket.holder}</p><p className="text-muted">{ticket.type}</p>
                      {ticket.number !== null && <p className="font-semibold">{signing('number', { number: ticket.number })}</p>}
                      {ticket.withBook && !ticket.cancelled && <p>{signing('withBook')}</p>}
                      {ticket.transferred && <p>{t('order.transferredTo', { name: ticket.holder })}</p>}
                      {ticket.checkedInAt && <p>{t('order.used', { date: at(ticket.checkedInAt) })}</p>}
                      {ticket.refund ? <p>{t(`order.refunds.${ticket.refund}`)}</p> : ticket.cancelled && <p>{t('order.cancelled')}</p>}
                    </div>
                    {ticket.code && <Button asChild className="print:hidden"><Link href={`/bilet/${ticket.code}`}><QrCode aria-hidden className="size-5" />{t('order.open')}</Link></Button>}
                    {order.signing && ticket.code && !ticket.cancelled && !event.cancelled && <div className="w-full max-w-xl print:hidden"><DedicationForm code={ticket.code} initial={ticket.dedication} /></div>}
                    {status === 'PAID' && !event.cancelled && canMove(ticket) && <div className="flex w-full print:hidden"><Transfer token={token} ticket={ticket} onDone={done} /></div>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Refund key={order.tickets.map((ticket) => `${ticket.refund}${ticket.cancelled}${ticket.transferred}`).join()} token={token} order={order} onDone={done} />
        </div>
        <section>
          <h2 className="mb-4 text-3xl">{paid ? t('order.receipt') : t('summary')}</h2>
          {order.isDemo && <Notice className="mb-5">{t('order.demo')}</Notice>}
          <dl className="border-b border-line">
            {order.items.map((item, index) => <Row key={index} name={t('line', { name: item.name, count: item.quantity })}>{item.price ? formatAzn(item.price * item.quantity) : t('free')}</Row>)}
            {order.discount > 0 && <Row name={t('discount')}>{formatAzn(-order.discount)}</Row>}
            <div className="flex items-baseline justify-between gap-6 border-t border-line py-3"><dt className="font-semibold">{t('total')}</dt><dd className="nums text-3xl font-semibold">{formatAzn(order.total)}</dd></div>
            <Row name={t('order.buyer')}>{order.name}</Row>
            {order.paidAt && order.total > 0 && <Row name={t('order.paidAt')}>{at(order.paidAt)}</Row>}
            {paid && payment?.card && <Row name={t('order.card')}>•••• {payment.card}</Row>}
            {paid && payment && <Row name={t('order.reference')}>{payment.reference}</Row>}
          </dl>
          {paid && <Button variant="secondary" className="mt-5 print:hidden" onClick={() => window.print()}><Printer aria-hidden className="size-5" />{t('order.print')}</Button>}
        </section>
      </div>
    </>
  );
}

export function PrintButton() {
  const t = useTranslations('tickets.ticket');
  return <Button variant="secondary" onClick={() => window.print()}><Printer aria-hidden className="size-5" />{t('print')}</Button>;
}
