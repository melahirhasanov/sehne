'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { signUpSchema } from '@sehne/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/lib/api';
import { showErrors } from '@/lib/form';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';
import { AuthPage } from './auth-page';

export function JoinPage({ code }: { code: string }) {
  const t = useTranslations('joinPage');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(signUpSchema), defaultValues: { code, name: '', email: '' } });
  const submit = handleSubmit(async (values) => {
    try {
      await api('/join', { method: 'POST', body: values });
      setSentTo(values.email);
    } catch (error) {
      showErrors(error, setError, ['code', 'name', 'email']);
    }
  });
  if (sentTo) return <AuthPage title={t('sentTitle')} text={t('sentText', { email: sentTo })}><Notice>{t('sentHint')}</Notice></AuthPage>;
  return (
    <AuthPage title={t('title')} text={t('text')}>
      <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
        <Field label={t('code')} hint={t('codeHint')} autoComplete="off" autoCapitalize="characters" spellCheck={false} error={errors.code?.message} {...register('code')} />
        <Field label={t('name')} autoComplete="name" error={errors.name?.message} {...register('name')} />
        <Field label={t('email')} type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
        <Button type="submit" loading={isSubmitting}>{t('submit')}</Button>
        <Link href={code ? `/daxil-ol?next=${encodeURIComponent(`/sagird?kod=${code}`)}` : '/daxil-ol'} className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4 hover:no-underline">{t('haveAccount')}</Link>
      </form>
    </AuthPage>
  );
}
