'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { messageOf } from '@/lib/form';
import { Button } from './button';
import { Notice } from './notice';

export function Loading() {
  const t = useTranslations('common');
  return <p role="status" className="flex min-h-40 items-center justify-center gap-3 text-muted"><LoaderCircle aria-hidden className="size-5 animate-spin" />{t('loading')}</p>;
}

/** Yüklənmə və xəta vəziyyəti bütün siyahılarda eynidir. */
export function Loadable<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const t = useTranslations('common');
  if (query.data !== undefined) return children(query.data);
  if (query.isPending) return <Loading />;
  return (
    <div className="grid justify-items-start gap-4">
      <Notice tone="bad">{messageOf(query.error)}</Notice>
      <Button variant="secondary" onClick={() => void query.refetch()}>{t('retry')}</Button>
    </div>
  );
}
