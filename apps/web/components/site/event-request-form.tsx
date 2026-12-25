'use client';

import { eventRequestSchema, REQUEST_BUDGETS, REQUEST_SERVICES, type RequestService } from '@sehne/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { api, ApiFailure } from '@/lib/api';
import { focusFirstError } from '@/lib/use-draft';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Field, SelectField, TextField } from '../ui/field';
import { Notice } from '../ui/notice';

const EMPTY = { typeId: '', day: '', guests: '', budget: '', wantedGuest: '', services: [] as RequestService[], message: '', name: '', email: '', phone: '' };
const REQUIRED = ['typeId', 'day', 'guests', 'budget', 'name', 'email', 'phone'] as const;
type Wrong = (typeof REQUIRED)[number];

export function EventRequestForm({ types }: { types: { id: string; name: string }[] }) {
  const t = useTranslations('request');
  const common = useTranslations('tickets.errors');
  const explain = useTicketErrors();
  const lang = useLocale();
  const [value, setValue] = useState(EMPTY);
  const [wrong, setWrong] = useState<Wrong[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const set = (changes: Partial<typeof EMPTY>) => {
    setValue((current) => ({ ...current, ...changes }));
    setWrong((current) => current.filter((key) => !(key in changes)));
    setFailure(null);
  };
  const reject = (fields: PropertyKey[]) => {
    setWrong(REQUIRED.filter((key) => fields.includes(key)));
    setFailure(common('fix'));
    focusFirstError();
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = eventRequestSchema.safeParse({ ...value, day: value.day || null, guests: value.guests ? Number(value.guests) : undefined, lang });
    if (!parsed.success) return reject(parsed.error.issues.map((issue) => issue.path[0]!));
    setBusy(true);
    setFailure(null);
    try {
      await api('/event-requests', { method: 'POST', body: parsed.data });
      setSentTo(parsed.data.email);
      setValue({ ...EMPTY, name: value.name, email: value.email, phone: value.phone });
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'VALIDATION_FAILED') reject(Object.keys(error.fields ?? {}));
      else setFailure(explain(error));
    }
    setBusy(false);
  };
  const error = (key: Wrong) => (wrong.includes(key) ? t(`errors.${key}`) : undefined);
  if (sentTo) return <div role="status" className="mt-10 grid max-w-3xl justify-items-start gap-4 border-t border-line pt-8"><h2 className="text-4xl">{t('sent')}</h2><p className="text-lg">{t('sentText', { email: sentTo })}</p><Button variant="secondary" onClick={() => setSentTo(null)}>{t('again')}</Button></div>;
  return (
    <form noValidate onSubmit={(event) => void send(event)} className="mt-10 grid max-w-3xl gap-12">
      <section className="grid gap-5">
        <h2 className="text-3xl">{t('about')}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField label={t('type')} value={value.typeId} error={error('typeId')} onChange={(event) => set({ typeId: event.target.value })}><option value="">{t('choose')}</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</SelectField>
          <Field label={t('guests')} inputMode="numeric" maxLength={6} value={value.guests} error={error('guests')} onChange={(event) => set({ guests: event.target.value.replace(/\D/g, '') })} />
          <SelectField label={t('budget')} value={value.budget} error={error('budget')} onChange={(event) => set({ budget: event.target.value })}><option value="">{t('choose')}</option>{REQUEST_BUDGETS.map((item) => <option key={item} value={item}>{t(`budgets.${item}`)}</option>)}</SelectField>
          <Field label={t('day')} type="date" value={value.day} error={error('day')} onChange={(event) => set({ day: event.target.value })} />
        </div>
        <Field label={t('wanted')} maxLength={200} value={value.wantedGuest} onChange={(event) => set({ wantedGuest: event.target.value })} />
        <fieldset><legend className="mb-1.5 font-medium">{t('services')}</legend><div className="grid gap-x-6 sm:grid-cols-2">{REQUEST_SERVICES.map((item) => <Check key={item} checked={value.services.includes(item)} onChange={(event) => set({ services: event.target.checked ? [...value.services, item] : value.services.filter((other) => other !== item) })}>{t(`service.${item}`)}</Check>)}</div></fieldset>
        <TextField label={t('message')} maxLength={2000} value={value.message} onChange={(event) => set({ message: event.target.value })} />
      </section>
      <section className="grid gap-5">
        <h2 className="text-3xl">{t('contact')}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('name')} name="name" autoComplete="name" maxLength={100} value={value.name} error={error('name')} onChange={(event) => set({ name: event.target.value })} />
          <Field label={t('phone')} name="tel" type="tel" autoComplete="tel" maxLength={20} value={value.phone} error={error('phone')} onChange={(event) => set({ phone: event.target.value })} />
          <Field label={t('email')} name="email" type="email" autoComplete="email" value={value.email} error={error('email')} onChange={(event) => set({ email: event.target.value })} />
        </div>
        {failure && <Notice tone="bad">{failure}</Notice>}
        <div className="grid justify-items-start gap-3"><Button type="submit" loading={busy}>{t('send')}</Button><p className="text-muted">{t('note')}</p></div>
      </section>
    </form>
  );
}
