'use client';

import type { SigningScreen } from '@sehne/shared';
import { useLocale, useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useLive } from '@/lib/use-live';
import { useWakeLock } from '@/lib/use-wake-lock';
import { Notice } from '../ui/notice';

/** Zaldakı böyük ekran. Uzaqdan oxunur, ona görə yalnız nömrələr var. */
export function SigningScreenView({ slug, initial }: { slug: string; initial: SigningScreen }) {
  const t = useTranslations('signing');
  const locale = useLocale();
  const { data, stale } = useLive(slug, () => api<SigningScreen>(`/events/${encodeURIComponent(slug)}/signing?lang=${locale}`), initial);
  useWakeLock();
  const state = data.paused ? 'screenPaused' : !data.opened ? 'screenWait' : data.current === null && !data.next.length ? 'screenEmpty' : null;
  return (
    <main className="grid min-h-svh grid-rows-[auto_1fr_auto] gap-[2vh] p-[4vmin]">
      <h1 className="text-[clamp(1.5rem,5vmin,4rem)] break-words">{data.title}</h1>
      <div className="grid content-center" aria-live="polite">
        {data.current !== null && <><p className="text-[clamp(1.5rem,6vmin,5rem)] leading-tight font-semibold">{t('now')}</p><p className="display nums text-[min(52vh,42vw)] leading-[0.85] text-accent">{data.current}</p></>}
        {state && <p className="display mt-[2vh] text-[clamp(2.5rem,11vmin,9rem)]">{t(state)}</p>}
      </div>
      <div className="grid gap-4">
        {data.next.length > 0 && <div className="flex flex-wrap items-baseline gap-x-[5vmin] gap-y-2 border-t border-line pt-[2vh]"><h2 className="font-body text-[clamp(1.25rem,4.5vmin,3.5rem)] font-semibold tracking-normal [font-stretch:normal]">{t('screenNext')}</h2><ol className="display nums flex flex-wrap gap-x-[5vmin] text-[clamp(2.5rem,11vmin,8rem)]">{data.next.map((number) => <li key={number}>{number}</li>)}</ol></div>}
        {stale && <Notice className="w-fit">{t('stale')}</Notice>}
      </div>
    </main>
  );
}
