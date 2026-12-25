'use client';

import { applicationSchema } from '@sehne/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { api, ApiFailure } from '@/lib/api';
import { focusFirstError } from '@/lib/use-draft';
import { useProblem } from '@/lib/use-problem';
import { Button } from '../ui/button';
import { Field, TextField } from '../ui/field';
import { Notice } from '../ui/notice';

const FIELDS = ['name', 'age', 'email', 'phone'] as const;
type Wrong = (typeof FIELDS)[number];

export function ApplicationForm({ slug }: { slug: string }) {
  const t = useTranslations('courses');
  const problem = useTranslations('problems');
  const explain = useProblem();
  const lang = useLocale();
  const [value, setValue] = useState({ name: '', age: '', email: '', phone: '', message: '' });
  const [wrong, setWrong] = useState<Wrong[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const set = (changes: Partial<typeof value>) => {
    setValue((current) => ({ ...current, ...changes }));
    setWrong((current) => current.filter((key) => !(key in changes)));
    setFailure(null);
  };
  const reject = (fields: PropertyKey[]) => {
    setWrong(FIELDS.filter((key) => fields.includes(key)));
    setFailure(problem('fix'));
    focusFirstError();
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = applicationSchema.safeParse({ ...value, age: value.age ? Number(value.age) : null, lang });
    if (!parsed.success) return reject(parsed.error.issues.map((issue) => issue.path[0]!));
    setBusy(true);
    setFailure(null);
    try {
      await api(`/course-pages/${encodeURIComponent(slug)}/applications`, { method: 'POST', body: parsed.data });
      setSentTo(parsed.data.email);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'VALIDATION_FAILED') reject(Object.keys(error.fields));
      else setFailure(explain(error));
    }
    setBusy(false);
  };
  const error = (key: Wrong) => (wrong.includes(key) ? t(`errors.${key}`) : undefined);
  if (sentTo) return <div role="status" className="grid gap-3"><h3 className="text-3xl">{t('sent')}</h3><p className="max-w-[60ch] text-lg">{t('sentText', { email: sentTo })}</p></div>;
  return (
    <form noValidate onSubmit={(event) => void send(event)} className="grid max-w-3xl gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('name')} name="name" autoComplete="name" maxLength={100} value={value.name} error={error('name')} onChange={(event) => set({ name: event.target.value })} />
        <Field label={t('studentAge')} inputMode="numeric" maxLength={2} value={value.age} error={error('age')} onChange={(event) => set({ age: event.target.value.replace(/\D/g, '') })} />
        <Field label={t('email')} name="email" type="email" autoComplete="email" hint={t('emailHint')} value={value.email} error={error('email')} onChange={(event) => set({ email: event.target.value })} />
        <Field label={t('phone')} name="tel" type="tel" autoComplete="tel" maxLength={30} value={value.phone} error={error('phone')} onChange={(event) => set({ phone: event.target.value })} />
      </div>
      <TextField label={t('message')} maxLength={1000} value={value.message} onChange={(event) => set({ message: event.target.value })} />
      {failure && <Notice tone="bad">{failure}</Notice>}
      <Button type="submit" loading={busy} className="justify-self-start">{t('send')}</Button>
    </form>
  );
}
