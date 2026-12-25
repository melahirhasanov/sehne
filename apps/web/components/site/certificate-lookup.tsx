'use client';

import { CERTIFICATE_CODE } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { focusFirstError } from '@/lib/use-draft';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

export function CertificateLookup() {
  const t = useTranslations('certificate');
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const find = (event: FormEvent) => {
    event.preventDefault();
    // Tiresiz və kiçik hərflə yazılan nömrə də işləyir.
    const plain = value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^SN/, '');
    const code = `SN-${plain.match(/.{1,4}/g)?.join('-') ?? ''}`;
    if (CERTIFICATE_CODE.test(code)) return router.push(`/sertifikat/${code}`);
    setError(t('badCode'));
    focusFirstError();
  };
  return (
    <form noValidate onSubmit={find} className="mt-8 grid max-w-md gap-5">
      <Field label={t('code')} hint={t('codeHint')} autoComplete="off" spellCheck={false} maxLength={30} value={value} error={error} onChange={(event) => { setValue(event.target.value); setError(undefined); }} />
      <Button type="submit" className="justify-self-start">{t('check')}</Button>
    </form>
  );
}
