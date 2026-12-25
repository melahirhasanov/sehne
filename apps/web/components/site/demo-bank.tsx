'use client';

import { DEMO_CARDS, type DemoPayment, type DemoScenario, formatAzn } from '@sehne/shared';
import { Check, CircleAlert, Landmark, LoaderCircle } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, ApiFailure } from '@/lib/api';
import { expiryText, groupDigits, isLiveExpiry, scenarioOf } from '@/lib/card';
import { focusFirstError } from '@/lib/use-draft';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';
import { HoldTimer } from './hold-timer';

/** Real bank da bir neçə saniyə düşünür. Cavab tez gəlsə belə, ekran oxunacaq qədər qalır. */
const PROCESSING_MS = 2600;
type Step = 'form' | 'processing' | 'done' | 'failed' | 'expired';

function Result({ icon, title, children, tone }: { icon: ReactNode; title: string; children: ReactNode; tone?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Ekran dəyişəndə fokus yeni başlığa keçir ki, ekran oxuyucusu nəticəni desin.
  useEffect(() => heading.current?.focus(), []);
  return <div className="grid justify-items-start gap-5 py-6"><span className={tone}>{icon}</span><h1 ref={heading} tabIndex={-1} className="text-4xl outline-none sm:text-5xl">{title}</h1>{children}</div>;
}

export function DemoBank({ reference, payment }: { reference: string; payment: DemoPayment }) {
  const t = useTranslations('tickets.bank');
  const tickets = useTranslations('tickets');
  const router = useRouter();
  const explain = useTicketErrors();
  const [step, setStep] = useState<Step>(payment.status === 'SUCCEEDED' ? 'done' : payment.status === 'FAILED' ? 'failed' : payment.expiresAt || !payment.order ? 'form' : 'expired');
  const [reason, setReason] = useState<DemoScenario | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [card, setCard] = useState({ number: groupDigits(DEMO_CARDS[0].number), holder: 'TEST USER', expiry: '12/30', cvv: '123' });
  const [retrying, setRetrying] = useState(false);
  const amount = formatAzn(payment.amount);
  const order = `/sifaris/${payment.order}`;
  /** Təhsil haqqının sifarişi yoxdur: şagird öz hesablarına qayıdır. */
  const invoice = payment.order === '';
  const back = (label: string, variant?: 'secondary') => <Button asChild variant={variant}>{invoice ? <NextLink href="/odenisler">{t('toInvoices')}</NextLink> : <Link href={order}>{label}</Link>}</Button>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const scenario = scenarioOf(card.number);
    const next = {
      ...(!scenario && { number: t('badNumber') }),
      ...(card.holder.trim().length < 2 && { holder: t('badHolder') }),
      ...(!isLiveExpiry(card.expiry, new Date()) && { expiry: t('badExpiry') }),
      ...(!/^\d{3}$/.test(card.cvv) && { cvv: t('badCvv') }),
    };
    setErrors(next);
    setFailure(null);
    if (!scenario || Object.keys(next).length) return focusFirstError();
    setStep('processing');
    try {
      // Serverə yalnız ssenarinin adı gedir.
      const [result] = await Promise.all([api<{ status: string; failure: DemoScenario | null }>(`/demo-bank/${reference}`, { method: 'POST', body: { scenario } }), new Promise((resolve) => setTimeout(resolve, PROCESSING_MS))]);
      setReason(result.failure);
      setStep(result.status === 'SUCCEEDED' ? 'done' : 'failed');
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'ORDER_CLOSED') return setStep('expired');
      setFailure(explain(error));
      setStep('form');
    }
  };
  const retry = async () => {
    // Yeni cəhdi hesabın öz səhifəsi başladır: orada kimin ödədiyi yoxlanır.
    if (invoice) return router.push('/odenisler');
    setRetrying(true);
    setFailure(null);
    try {
      const { url } = await api<{ url: string | null }>(`/orders/${payment.order}/pay`, { method: 'POST' });
      router.push(url ?? order);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'ORDER_CLOSED') setStep('expired');
      else setFailure(explain(error));
      setRetrying(false);
    }
  };

  if (step === 'processing') return <Result icon={<LoaderCircle aria-hidden className="size-14 animate-spin" />} title={t('processing')} tone="text-accent"><p className="text-lg">{t('processingText')}</p></Result>;
  if (step === 'done') return <Result icon={<Check aria-hidden className="size-14" />} title={t('done')} tone="text-good"><p className="text-lg">{t(invoice ? 'doneInvoice' : 'doneText', { amount })}</p><Notice>{tickets('order.demo')}</Notice>{back(t('toTicket'))}</Result>;
  if (step === 'expired') return <Result icon={<CircleAlert aria-hidden className="size-14" />} title={t(invoice ? 'expiredInvoiceTitle' : 'expired')} tone="text-bad"><p className="max-w-[50ch] text-lg">{t(invoice ? 'expiredInvoice' : 'expiredText')}</p>{back(t('toOrder'))}</Result>;
  if (step === 'failed') {
    return (
      <Result icon={<CircleAlert aria-hidden className="size-14" />} title={t('failed')} tone="text-bad">
        <p className="max-w-[50ch] text-lg">{t(reason === 'insufficient' ? 'insufficient' : 'declined')}</p>
        {payment.expiresAt && <HoldTimer until={payment.expiresAt} onEnd={() => setStep('expired')} />}
        {failure && <Notice tone="bad">{failure}</Notice>}
        <div className="flex flex-wrap gap-3"><Button loading={retrying} onClick={() => void retry()}>{t('retry')}</Button>{back(t('toOrder'), 'secondary')}</div>
      </Result>
    );
  }
  return (
    <>
      <h1 className="flex items-center gap-4 text-4xl sm:text-5xl"><Landmark aria-hidden className="size-9 shrink-0" />{t('title')}</h1>
      <p className="mt-3 text-lg break-words">{payment.event}</p>
      <Notice className="mt-6">{tickets('demo')}</Notice>
      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 border-y border-line py-4"><p>{t('amount')}</p><p className="nums text-4xl font-semibold">{amount}</p></div>
      {payment.expiresAt && <div className="mt-3"><HoldTimer until={payment.expiresAt} onEnd={() => setStep('expired')} /></div>}
      <form noValidate className="mt-6 grid gap-5" onSubmit={(event) => void submit(event)}>
        <fieldset>
          <legend className="mb-1.5 font-medium">{t('cards')}</legend>
          <div className="grid border border-line">
            {DEMO_CARDS.map(({ number, scenario }) => (
              <label key={number} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 px-4 py-2 not-first:border-t not-first:border-line has-checked:bg-surface has-checked:font-semibold has-focus-visible:outline-3 has-focus-visible:outline-ink">
                <span className="flex items-center gap-3"><input type="radio" name="test-card" className="size-5" checked={scenarioOf(card.number) === scenario} onChange={() => { setCard({ ...card, number: groupDigits(number) }); setErrors({}); }} />{t(`scenarios.${scenario}`)}</span>
                <span className="nums">{groupDigits(number)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {/* autoComplete bilərəkdən söndürülüb: brauzer burada real kartı təklif etməsin. */}
        <Field label={t('number')} inputMode="numeric" autoComplete="off" value={card.number} error={errors.number} onChange={(event) => setCard({ ...card, number: groupDigits(event.target.value) })} />
        <Field label={t('holder')} autoComplete="off" value={card.holder} error={errors.holder} onChange={(event) => setCard({ ...card, holder: event.target.value })} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('expiry')} inputMode="numeric" autoComplete="off" value={card.expiry} error={errors.expiry} onChange={(event) => setCard({ ...card, expiry: expiryText(event.target.value) })} />
          <Field label={t('cvv')} inputMode="numeric" autoComplete="off" maxLength={3} value={card.cvv} error={errors.cvv} onChange={(event) => setCard({ ...card, cvv: event.target.value.replace(/\D/g, '') })} />
        </div>
        {failure && <Notice tone="bad">{failure}</Notice>}
        <Button type="submit" className="w-full">{t('pay', { amount })}</Button>
        <p className="text-muted">{t('local')}</p>
      </form>
    </>
  );
}
