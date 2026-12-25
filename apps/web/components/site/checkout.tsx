'use client';

import { type CreateOrder, createOrderSchema, type EventOffer, formatAzn, HOLD_MINUTES, joinWaitlistSchema, priceOrder, type TicketOffer, wrongAnswers } from '@sehne/shared';
import { Minus, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { getPathname, Link } from '@/i18n/navigation';
import { api, ApiFailure } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { focusFirstError } from '@/lib/use-draft';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { Button } from '../ui/button';
import { Field, SelectField, TextField } from '../ui/field';
import { Notice } from '../ui/notice';
import { SlotPicker } from './slot-picker';

type Priced = { subtotal: number; discount: number; total: number };
type Errors = Record<string, string>;
const step = 'inline-grid size-12 place-items-center border border-current hover:bg-surface disabled:border-dashed disabled:border-line disabled:text-muted';

function Waitlist({ offer, type, invite, contact, answers, onContact }: { offer: EventOffer; type: TicketOffer; invite: string; contact: { name: string; email: string }; answers: Record<string, string>; onContact: (changes: Partial<{ name: string; email: string }>) => void }) {
  const t = useTranslations('tickets');
  const explain = useTicketErrors();
  const lang = useLocale();
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(type.min);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const send = async () => {
    const parsed = joinWaitlistSchema.safeParse({ typeId: type.id, quantity, ...contact, answers, invite, lang });
    if (!parsed.success) {
      const wrong = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setErrors({ ...(wrong.has('name') && { name: t('errors.name') }), ...(wrong.has('email') && { email: t('errors.email') }) });
      return focusFirstError();
    }
    setBusy(true);
    setErrors({});
    setFailure(null);
    try {
      await api(`/events/${offer.slug}/waitlist`, { method: 'POST', body: parsed.data });
      setSentTo(parsed.data.email);
    } catch (error) {
      // Növbəyə yazılmaq üçün də təşkilatçının sualları cavablanmalıdır, onlar aşağıdakı formadadır.
      setFailure(error instanceof ApiFailure && error.code === 'VALIDATION_FAILED' ? `${t('questions')}: ${t('errors.answer')}` : explain(error));
    } finally {
      setBusy(false);
    }
  };
  if (sentTo) return <Notice tone="good">{t('waitDone', { email: sentTo })}</Notice>;
  if (!open) return <Button variant="secondary" onClick={() => setOpen(true)}>{t('join')}</Button>;
  return (
    <div className="grid w-full gap-4 bg-surface p-5">
      <h3 className="text-2xl">{t('waitTitle', { name: type.name })}</h3>
      <p>{t('waitText')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('name')} autoComplete="name" value={contact.name} error={errors.name} onChange={(event) => onContact({ name: event.target.value })} />
        <Field label={t('email')} type="email" autoComplete="email" value={contact.email} error={errors.email} onChange={(event) => onContact({ email: event.target.value })} />
      </div>
      <div className="max-w-52"><SelectField label={t('waitCount')} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))}>{Array.from({ length: type.max - type.min + 1 }, (_, index) => type.min + index).map((count) => <option key={count} value={count}>{count}</option>)}</SelectField></div>
      {failure && <Notice tone="bad">{failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button loading={busy} onClick={() => void send()}>{t('waitSend')}</Button><Button variant="secondary" onClick={() => setOpen(false)}>{t('close')}</Button></div>
    </div>
  );
}

export function Checkout({ offer, invite }: { offer: EventOffer; invite: string }) {
  const t = useTranslations('tickets');
  const locale = useLocale();
  const router = useRouter();
  const dates = useDates();
  const explain = useTicketErrors();
  const signing = useTranslations('signing');
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [contact, setContact] = useState({ name: '', email: '' });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [slotId, setSlotId] = useState<string | null>(null);
  const [promo, setPromo] = useState('');
  const [applied, setApplied] = useState<{ code: string; price: Priced } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<'order' | 'promo' | null>(null);

  /** Düzəldilən sahənin xətası dərhal gedir. */
  const clear = (...names: string[]) => {
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([name]) => !names.includes(name))));
    setFailure(null);
  };
  const lines = offer.types.flatMap((type) => (chosen[type.id] ? [{ type, quantity: chosen[type.id]! }] : []));
  const people = lines.reduce((sum, { quantity }) => sum + quantity, 0);
  const items = lines.map(({ type, quantity }) => ({ typeId: type.id, quantity }));
  const price = applied?.price ?? priceOrder(lines.map(({ type, quantity }) => ({ price: type.price, quantity })), null);
  const review = offer.mode === 'APPROVAL';
  const sellable = offer.types.some((type) => type.state === 'on');

  const checkPromo = async (code: string, nextItems: typeof items) => {
    setBusy('promo');
    try {
      setApplied({ code, price: await api<Priced>(`/events/${offer.slug}/promo`, { method: 'POST', body: { items: nextItems, promo: code } }) });
      clear('promo');
    } catch (error) {
      setApplied(null);
      setErrors((current) => ({ ...current, promo: explain(error) }));
    } finally {
      setBusy(null);
    }
  };
  const change = (type: TicketOffer, by: number) => {
    const current = chosen[type.id] ?? 0;
    const top = Math.min(type.max, type.left);
    // Minimumdan az seçim olmur: 0-dan birbaşa minimuma, minimumdan 0-a keçir.
    const next = by > 0 ? Math.min(top, current === 0 ? type.min : current + 1) : current <= type.min ? 0 : current - 1;
    const all = { ...chosen, [type.id]: next };
    setChosen(all);
    setFailure(null);
    if (!applied) return;
    const nextItems = offer.types.flatMap((item) => (all[item.id] ? [{ typeId: item.id, quantity: all[item.id]! }] : []));
    if (nextItems.length) void checkPromo(applied.code, nextItems); else setApplied(null);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!items.length) return setFailure(t('errors.pick'));
    const body: CreateOrder = { items, ...contact, answers, promo: applied?.code ?? '', slotId, invite, lang: locale };
    const parsed = createOrderSchema.safeParse(body);
    const wrong = new Set(parsed.error?.issues.map((issue) => issue.path[0]));
    const slot = offer.slots?.find((item) => item.id === slotId);
    const next: Errors = { ...(offer.slots && (!slot || slot.left < people) && { slotId: signing('choose') }), ...(wrong.has('name') && { name: t('errors.name') }), ...(wrong.has('email') && { email: t('errors.email') }), ...Object.fromEntries(wrongAnswers(offer.questions, answers).map((id) => [`answers.${id}`, t('errors.answer')])) };
    setErrors(next);
    if (Object.keys(next).length || !parsed.success) {
      setFailure(t('errors.fix'));
      return focusFirstError();
    }
    setBusy('order');
    setFailure(null);
    try {
      const { token, url } = await api<{ token: string; url: string | null }>(`/events/${offer.slug}/orders`, { method: 'POST', body: parsed.data });
      router.push(url ?? getPathname({ href: `/sifaris/${token}`, locale }));
    } catch (error) {
      setFailure(explain(error));
      setBusy(null);
      // Qalan yer sayı köhnəlib, serverdən yenisi oxunur.
      if (error instanceof ApiFailure && error.code === 'SLOT_FULL') {
        setSlotId(null);
        setErrors({ slotId: signing('choose') });
        router.refresh();
        focusFirstError();
      }
      if (error instanceof ApiFailure && ['SOLD_OUT', 'NOT_ON_SALE'].includes(error.code)) {
        setChosen({});
        setApplied(null);
        router.refresh();
      }
    }
  };
  const answer = (id: string, value: string) => {
    setAnswers((current) => ({ ...current, [id]: value }));
    clear(`answers.${id}`);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_22rem]">
      <div className="grid min-w-0 content-start gap-10">
        <section>
          <h2 className="mb-4 text-3xl">{t('choose')}</h2>
          <ul className="border-b border-line">
            {offer.types.map((type) => {
              const count = chosen[type.id] ?? 0;
              return (
                <li key={type.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line py-5">
                  <div className="min-w-0 flex-1 basis-60">
                    <h3 className="font-body text-xl font-semibold tracking-normal [font-stretch:normal]">{type.name}</h3>
                    {type.description && <p>{type.description}</p>}
                    {type.withBook && <p>{signing('withBook')}</p>}
                    <p className="mt-1"><span className="font-semibold">{type.price ? formatAzn(type.price) : t('free')}</span>{type.state === 'on' && <span className="text-muted">, {t(type.left <= 10 ? 'few' : 'places', { count: type.left })}</span>}</p>
                    {type.state === 'on' && type.min > 1 && <p className="text-muted">{t('limit', { min: type.min, max: type.max })}</p>}
                  </div>
                  {type.state === 'on' ? (
                    <div className="flex items-center gap-2">
                      <button type="button" className={step} aria-label={t('less', { name: type.name })} disabled={count === 0} onClick={() => change(type, -1)}><Minus aria-hidden className="size-5" /></button>
                      <output aria-live="polite" className="nums min-w-10 text-center text-2xl font-semibold">{count}</output>
                      <button type="button" className={step} aria-label={t('more', { name: type.name })} disabled={count >= Math.min(type.max, type.left) || type.min > type.left} onClick={() => change(type, 1)}><Plus aria-hidden className="size-5" /></button>
                    </div>
                  ) : (
                    <>
                      <p className="font-semibold text-muted">{type.state === 'soon' && type.salesFrom ? t('soonFrom', { date: `${dates.day(type.salesFrom)}, ${dates.time(type.salesFrom)}` }) : t(type.state === 'sold_out' ? 'soldOut' : 'ended')}</p>
                      {type.state === 'sold_out' && offer.waitlist && <Waitlist offer={offer} type={type} invite={invite} contact={contact} answers={answers} onContact={(changes) => setContact((current) => ({ ...current, ...changes }))} />}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        {sellable && offer.slots && (
          <section>
            <h2 className="text-3xl">{signing('pick')}</h2>
            <p className="mt-2 mb-4 max-w-[60ch]">{signing('pickText')}</p>
            <SlotPicker options={offer.slots} need={Math.max(1, people)} value={slotId} error={errors.slotId} onChange={(id) => { setSlotId(id); clear('slotId'); }} />
          </section>
        )}
        {sellable && (
          <section>
            <h2 className="mb-4 text-3xl">{t('contact')}</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('name')} name="name" autoComplete="name" value={contact.name} error={errors.name} onChange={(event) => { setContact({ ...contact, name: event.target.value }); clear('name'); }} />
              <Field label={t('email')} name="email" type="email" autoComplete="email" hint={t('emailHint')} value={contact.email} error={errors.email} onChange={(event) => { setContact({ ...contact, email: event.target.value }); clear('email'); }} />
            </div>
          </section>
        )}
        {offer.questions.length > 0 && (sellable || offer.waitlist) && (
          <section>
            <h2 className="mb-4 text-3xl">{t('questions')}</h2>
            <div className="grid max-w-2xl gap-5">
              {offer.questions.map((question) => {
                const common = { label: question.required ? question.label : t('optional', { label: question.label }), value: answers[question.id] ?? '', error: errors[`answers.${question.id}`] };
                if (question.kind === 'TEXT') return <TextField key={question.id} {...common} rows={2} maxLength={500} onChange={(event) => answer(question.id, event.target.value)} />;
                const options = question.kind === 'YES_NO' ? [['yes', t('yes')], ['no', t('no')]] : question.options.map((option, index) => [String(index), option]);
                return <SelectField key={question.id} {...common} onChange={(event) => answer(question.id, event.target.value)}><option value="">{t('choice')}</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>;
              })}
            </div>
          </section>
        )}
      </div>
      {sellable && (
        <aside className="grid content-start gap-5 lg:sticky lg:top-6 lg:self-start">
          <h2 className="text-3xl">{t('summary')}</h2>
          {lines.length ? (
            <dl className="border-b border-line">
              {lines.map(({ type, quantity }) => <div key={type.id} className="flex justify-between gap-4 border-t border-line py-3"><dt>{t('line', { name: type.name, count: quantity })}</dt><dd className="nums font-medium">{formatAzn(type.price * quantity)}</dd></div>)}
              {price.discount > 0 && <div className="flex justify-between gap-4 border-t border-line py-3"><dt>{t('discount')}</dt><dd className="nums font-medium">{formatAzn(-price.discount)}</dd></div>}
              <div className="flex items-baseline justify-between gap-4 border-t border-line py-3"><dt className="font-semibold">{t('total')}</dt><dd className="nums text-3xl font-semibold" aria-live="polite">{formatAzn(price.total)}</dd></div>
            </dl>
          ) : <p>{t('nothing')}</p>}
          {lines.some(({ type }) => type.price > 0) && (
            <div className="grid gap-2">
              <div className="flex items-start gap-3">
                <Field className="min-w-0 flex-1" label={t('promo')} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={promo} error={errors.promo} onChange={(event) => { setPromo(event.target.value); setApplied(null); clear('promo'); }} onKeyDown={(event) => { if (event.key === 'Enter' && promo.trim()) { event.preventDefault(); void checkPromo(promo.trim().toUpperCase(), items); } }} />
                <Button variant="secondary" className="mt-[1.875rem] px-4" loading={busy === 'promo'} disabled={!promo.trim()} onClick={() => void checkPromo(promo.trim().toUpperCase(), items)}>{t('applyPromo')}</Button>
              </div>
              <p role="status" className="font-medium text-good empty:hidden">{applied && t('promoOn', { code: applied.code })}</p>
            </div>
          )}
          {failure && <Notice tone="bad">{failure}</Notice>}
          <Button type="submit" className="w-full" loading={busy === 'order'}>{review ? t('send') : lines.length && price.total === 0 ? t('getFree') : t('pay')}</Button>
          <p>{review ? t('reviewNote') : t('hold', { minutes: HOLD_MINUTES })}</p>
          <p className="text-muted">{offer.refund || (offer.refundHours === null ? t('noRefund') : t('refundTill', { hours: offer.refundHours }))}</p>
          {offer.demo && offer.types.some((type) => type.price > 0) && <Notice>{t('demo')}</Notice>}
        </aside>
      )}
    </form>
  );
}

export function NoSale({ title, text, slug }: { title: string; text?: string; slug: string }) {
  const t = useTranslations('tickets');
  return <div className="mt-8 grid justify-items-start gap-4 border border-dashed border-line p-8"><h2 className="text-3xl">{title}</h2>{text && <p className="max-w-[55ch] text-lg">{text}</p>}<Button asChild variant="secondary"><Link href={`/tedbirler/${slug}`}>{t('back')}</Link></Button></div>;
}
