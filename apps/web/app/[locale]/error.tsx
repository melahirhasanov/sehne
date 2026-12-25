'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { startTransition } from 'react';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('failure');
  const router = useRouter();
  // Məlumat serverdə oxunur, ona görə əvvəl server hissəsi yenilənir.
  const retry = () => startTransition(() => {
    router.refresh();
    reset();
  });
  return (
    <SiteShell>
      <h1 className="text-5xl sm:text-7xl">{t('title')}</h1>
      <p role="alert" className="mt-5 max-w-[52ch] text-lg">{t('text')}</p>
      <Button className="mt-8" onClick={retry}>{t('retry')}</Button>
    </SiteShell>
  );
}
