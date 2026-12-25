'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, confirmPasswordSchema, type DeviceSession, PASSWORD_MIN } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, download } from '@/lib/api';
import { messageOf, showErrors } from '@/lib/form';
import { deviceName } from '@/lib/device';
import { ME } from '@/lib/session';
import { useLabels } from '@/lib/use-labels';
import { MfaSetup } from './auth/mfa-setup';
import { MyCertificates } from './cabinet/certificates';
import { NoticeSettings } from './cabinet/notices';
import { MyTickets } from './my-tickets';
import { PageHead, Section, useCurrentUser } from './shell';
import { Button } from './ui/button';
import { Confirm } from './ui/confirm';
import { Field } from './ui/field';
import { Loadable } from './ui/loadable';
import { Notice } from './ui/notice';

function ChangePassword() {
  const t = useTranslations('account');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { current: '', password: '' } });
  const submit = handleSubmit(async (values) => {
    setDone(false);
    try {
      await api('/auth/password/change', { method: 'POST', body: values });
      reset();
      setDone(true);
    } catch (error) {
      showErrors(error, setError, ['current', 'password']);
    }
  });
  return (
    <form noValidate className="grid max-w-md gap-5" onSubmit={(event) => void submit(event)}>
      <Field label={t('current')} type="password" autoComplete="current-password" error={errors.current?.message} {...register('current')} />
      <Field label={t('new')} type="password" autoComplete="new-password" hint={t('rule', { min: PASSWORD_MIN })} error={errors.password?.message} {...register('password')} />
      {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
      {done && <Notice tone="good">{t('passwordDone')}</Notice>}
      <Button type="submit" className="justify-self-start" loading={isSubmitting}>{t('change')}</Button>
    </form>
  );
}

function DisableMfa() {
  const t = useTranslations('account');
  const queries = useQueryClient();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(confirmPasswordSchema), defaultValues: { password: '' } });
  const submit = handleSubmit(async (values) => {
    try {
      await api('/auth/mfa/disable', { method: 'POST', body: values });
      await queries.invalidateQueries({ queryKey: ME });
    } catch (error) {
      showErrors(error, setError, ['password']);
    }
  });
  return (
    <form noValidate className="grid max-w-md gap-5" onSubmit={(event) => void submit(event)}>
      <Field label={t('current')} type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
      {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
      <Button type="submit" variant="secondary" className="justify-self-start" loading={isSubmitting}>{t('mfaDisable')}</Button>
    </form>
  );
}

function Mfa() {
  const t = useTranslations('account');
  const me = useCurrentUser();
  const [open, setOpen] = useState(false);
  if (open) return <div className="max-w-md"><MfaSetup onDone={() => setOpen(false)} /></div>;
  if (!me.mfaEnabled) return <div className="grid justify-items-start gap-4"><p>{t('mfaOff')}</p><Button variant="secondary" onClick={() => setOpen(true)}>{t('mfaEnable')}</Button></div>;
  return <div className="grid gap-5"><Notice tone="good" className="justify-self-start">{t('mfaOn')}</Notice>{me.mfaRequired ? <p>{t('mfaRequired')}</p> : <DisableMfa />}</div>;
}

function Devices() {
  const t = useTranslations('account');
  const { dateTime } = useLabels();
  const queries = useQueryClient();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<DeviceSession[]>('/auth/sessions') });
  const act = async (path: string, method: 'POST' | 'DELETE') => {
    await api(path, { method });
    await queries.invalidateQueries({ queryKey: ['sessions'] });
  };
  return (
    <Loadable query={sessions}>
      {(rows) => (
        <div className="grid gap-5">
          <ul className="border-t border-line">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
                <div><p className="font-semibold">{deviceName(row.userAgent) ?? t('unknownDevice')}</p><p className="text-muted">{t('seen', { date: dateTime(row.lastSeenAt), ip: row.ip })}</p></div>
                {row.current ? <span className="font-medium text-good">{t('thisDevice')}</span> : <Confirm label={t('signOut')} title={t('signOutTitle')} text={t('signOutText')} action={() => act(`/auth/sessions/${row.id}`, 'DELETE')} />}
              </li>
            ))}
          </ul>
          {rows.length > 1 && <div><Confirm label={t('signOutOthers')} title={t('signOutOthersTitle')} text={t('signOutOthersText')} action={() => act('/auth/sessions/revoke-others', 'POST')} /></div>}
        </div>
      )}
    </Loadable>
  );
}

function MyData() {
  const t = useTranslations('account');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const get = async () => {
    setBusy(true);
    setError(null);
    await download('/auth/my-data.json', 'melumatlarim.json').catch((reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return <div className="grid justify-items-start gap-4">{error && <Notice tone="bad">{error}</Notice>}<Button variant="secondary" loading={busy} onClick={() => void get()}>{t('dataGet')}</Button></div>;
}

export function Account() {
  const t = useTranslations('account');
  const notices = useTranslations('notices');
  const me = useCurrentUser();
  const { role } = useLabels();
  return (
    <>
      <PageHead title={me.name} text={`${me.email}, ${me.roles.map(role).join(', ')}`} />
      <MyTickets />
      <MyCertificates />
      <Section title={notices('title')} text={notices('settingsText')}><NoticeSettings /></Section>
      <Section title={t('password')} text={t('passwordText')}><ChangePassword /></Section>
      <Section title={t('mfa')} text={t('mfaText')}><Mfa /></Section>
      <Section title={t('devices')} text={t('devicesText')}><Devices /></Section>
      <Section title={t('data')} text={t('dataText')}><MyData /></Section>
    </>
  );
}
