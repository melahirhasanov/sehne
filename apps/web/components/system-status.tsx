'use client';

import { healthSchema } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from './ui/button';

type State = 'loading' | 'ok' | 'degraded' | 'error';

async function readHealth(): Promise<State> {
  try {
    const response = await fetch('/api/v1/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return healthSchema.parse(await response.json()).status;
  } catch {
    return 'error';
  }
}

export function SystemStatus() {
  const t = useTranslations('design');
  const [state, setState] = useState<State>('loading');
  useEffect(() => {
    let alive = true;
    void readHealth().then((next) => { if (alive) setState(next); });
    return () => { alive = false; };
  }, []);
  const retry = async () => {
    setState('loading');
    setState(await readHealth());
  };
  const label = { loading: t('systemLoading'), ok: t('systemOk'), degraded: t('systemDegraded'), error: t('systemError') }[state];
  const color = { loading: 'text-muted', ok: 'text-good', degraded: 'text-warn', error: 'text-bad' }[state];
  return (
    <div className="grid justify-items-start gap-4">
      <p role="status" className={`text-lg font-semibold ${color}`}>{label}</p>
      <Button variant="secondary" loading={state === 'loading'} onClick={retry}>{t('retry')}</Button>
    </div>
  );
}
