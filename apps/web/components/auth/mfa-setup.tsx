'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { codeSchema } from '@sehne/shared';
import { useQueryClient } from '@tanstack/react-query';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api } from '@/lib/api';
import { messageOf, showErrors } from '@/lib/form';
import { ME } from '@/lib/session';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';

export function MfaSetup({ onDone }: { onDone: () => void }) {
  const t = useTranslations('mfa');
  const queries = useQueryClient();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } });

  const start = async () => {
    setStarting(true);
    setStartError(null);
    try {
      setSetup(await api('/auth/mfa/setup', { method: 'POST' }));
    } catch (error) {
      setStartError(messageOf(error));
    } finally {
      setStarting(false);
    }
  };
  const submit = handleSubmit(async (values) => {
    try {
      const result = await api<{ recoveryCodes: string[] }>('/auth/mfa/enable', { method: 'POST', body: values });
      setCodes(result.recoveryCodes);
    } catch (error) {
      showErrors(error, setError, ['code']);
    }
  });
  const finish = async () => {
    await queries.refetchQueries({ queryKey: ME });
    onDone();
  };

  if (codes) {
    return (
      <div className="grid gap-5">
        <Notice tone="good">{t('done')}</Notice>
        <p>{t('codesText')}</p>
        <ul className="grid gap-x-6 gap-y-2 border-y border-line py-4 font-mono sm:grid-cols-2">{codes.map((code) => <li key={code}>{code}</li>)}</ul>
        <Button onClick={() => void finish()}>{t('saved')}</Button>
      </div>
    );
  }
  if (!setup) {
    return (
      <div className="grid justify-items-start gap-5">
        <p>{t('need')}</p>
        {startError && <Notice tone="bad">{startError}</Notice>}
        <Button loading={starting} onClick={() => void start()}>{t('start')}</Button>
      </div>
    );
  }
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <p>{t('scan')}</p>
      <Image src={`data:image/svg+xml,${encodeURIComponent(setup.qr)}`} alt={t('qr')} width={208} height={208} unoptimized className="bg-white" />
      <p>{t('manual')} <code className="mt-1 block break-all select-all">{setup.secret}</code></p>
      <Field label={t('code')} inputMode="numeric" autoComplete="one-time-code" error={errors.code?.message} {...register('code')} />
      {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
      <Button type="submit" loading={isSubmitting}>{t('enable')}</Button>
    </form>
  );
}
