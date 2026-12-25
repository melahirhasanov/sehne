'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { codeSchema, loginSchema } from '@sehne/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/lib/api';
import { messageOf, showErrors } from '@/lib/form';
import { destination, logout, ME, useMe } from '@/lib/session';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field } from '../ui/field';
import { Loading } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { AuthPage } from './auth-page';
import { MfaSetup } from './mfa-setup';

function Credentials() {
  const t = useTranslations('login');
  const queries = useQueryClient();
  const [who, setWho] = useState<'student' | 'teacher'>('student');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const submit = handleSubmit(async (values) => {
    try {
      await api('/auth/login', { method: 'POST', body: values });
      await queries.refetchQueries({ queryKey: ME });
    } catch (error) {
      showErrors(error, setError, ['email', 'password']);
    }
  });
  return (
    <AuthPage title={t(`${who}Title`)} text={t(`${who}Text`)}>
      <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
        <Choice legend={t('who')} name="who" value={who} onChange={setWho} options={[{ value: 'student', label: t('student') }, { value: 'teacher', label: t('teacher') }]} />
        <Field label={t('email')} type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
        <Field label={t('password')} type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
        <Button type="submit" loading={isSubmitting}>{t('submit')}</Button>
        <Link href="/sifre/berpa" className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4 hover:no-underline">{t('forgot')}</Link>
        {who === 'student' && <Link href="/qosul" className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4 hover:no-underline">{t('join')}</Link>}
        <p className="text-muted">{t('others')}</p>
      </form>
    </AuthPage>
  );
}

function Code() {
  const t = useTranslations('login');
  const queries = useQueryClient();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } });
  const submit = handleSubmit(async (values) => {
    try {
      await api('/auth/mfa/verify', { method: 'POST', body: values });
      await queries.refetchQueries({ queryKey: ME });
    } catch (error) {
      showErrors(error, setError, ['code']);
    }
  });
  return (
    <AuthPage title={t('codeTitle')} text={t('codeText')}>
      <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
        <Field label={t('code')} autoComplete="one-time-code" autoFocus spellCheck={false} hint={t('codeHint')} error={errors.code?.message} {...register('code')} />
        {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
        <Button type="submit" loading={isSubmitting}>{t('confirm')}</Button>
        <Button variant="quiet" className="justify-self-start" onClick={() => void logout().catch((error: unknown) => setError('root', { message: messageOf(error) }))}>{t('otherAccount')}</Button>
      </form>
    </AuthPage>
  );
}

export function Login({ next }: { next?: string }) {
  const t = useTranslations('login');
  const router = useRouter();
  const { data: me, isPending } = useMe();
  // Ehtiyat kodları görünəndə səhifə dəyişməsin: istifadəçi onları saxlamalıdır.
  const [setupOpen, setSetupOpen] = useState(false);
  if (me?.state === 'mfa_setup' && !setupOpen) setSetupOpen(true);
  const ready = me?.state === 'ready' && !setupOpen;
  useEffect(() => {
    if (ready) router.replace(destination(me.areas, next));
  }, [ready, me, next, router]);

  if (setupOpen) return <AuthPage title={t('setupTitle')} text={t('setupText')}><MfaSetup onDone={() => setSetupOpen(false)} /></AuthPage>;
  if (isPending || ready) return <main className="grid min-h-svh place-items-center"><Loading /></main>;
  return me?.state === 'mfa' ? <Code /> : <Credentials />;
}
