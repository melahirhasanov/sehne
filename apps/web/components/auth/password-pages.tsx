'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { forgotSchema, newPasswordSchema, PASSWORD_MIN } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/lib/api';
import { showErrors } from '@/lib/form';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Loadable, Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { AuthPage } from './auth-page';

export function ForgotPassword() {
  const t = useTranslations('password');
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const submit = handleSubmit(async (values) => {
    try {
      await api('/auth/password/forgot', { method: 'POST', body: values });
      setSent(true);
    } catch (error) {
      showErrors(error, setError, ['email']);
    }
  });
  return (
    <AuthPage title={t('forgotTitle')} text={t('forgotText')}>
      {sent ? <Notice tone="good">{t('sent')}</Notice> : (
        <form method="post" noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
          <Field label={t('email')} type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
          {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
          <Button type="submit" loading={isSubmitting}>{t('send')}</Button>
        </form>
      )}
      <Link href="/daxil-ol" className="mt-5 inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('back')}</Link>
    </AuthPage>
  );
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

function PasswordForm({ token }: { token: string }) {
  const t = useTranslations('password');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(newPasswordSchema), defaultValues: { password: '' } });
  const submit = handleSubmit(async ({ password }) => {
    try {
      await api('/auth/password/set', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (error) {
      showErrors(error, setError, ['password']);
    }
  });
  if (done) return <div className="grid gap-5"><Notice tone="good">{t('saved')}</Notice><Button asChild><Link href="/daxil-ol">{t('login')}</Link></Button></div>;
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <Field label={t('new')} type="password" autoComplete="new-password" hint={t('rule', { min: PASSWORD_MIN })} error={errors.password?.message} {...register('password')} />
      {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
      <Button type="submit" loading={isSubmitting}>{t('save')}</Button>
    </form>
  );
}

function LinkedForm({ token }: { token: string }) {
  const t = useTranslations('password');
  const link = useQuery({ queryKey: ['link', token], queryFn: () => api<{ kind: 'INVITE' | 'RESET'; name: string; email: string }>('/auth/password/link', { method: 'POST', body: { token } }), staleTime: Infinity, refetchOnWindowFocus: false });
  if (link.isError) return <AuthPage title={t('badTitle')} text={t('badText')}><Button asChild><Link href="/sifre/berpa">{t('newLink')}</Link></Button></AuthPage>;
  return (
    <Loadable query={link}>
      {(data) => <AuthPage title={t(`${data.kind}Title`)} text={t(`${data.kind}Text`, { name: data.name, email: data.email })}><PasswordForm token={token} /></AuthPage>}
    </Loadable>
  );
}

/** Açar ünvanın # hissəsindədir, serverə səhifə sorğusu ilə getmir. */
export function NewPassword() {
  const token = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  if (token === null) return <Loading />;
  return <LinkedForm key={token} token={token} />;
}
