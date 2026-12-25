'use client';

import { type StageScreen, stageRoom } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { api } from '@/lib/api';
import { useLive } from '@/lib/use-live';
import { useWakeLock } from '@/lib/use-wake-lock';
import { Notice } from '../ui/notice';
import { PollScreen } from './poll';

/** Zaldakı böyük ekran: aparıcının seçdiyi sual və ya səsvermə, kənarda telefon üçün QR. */
export function StageScreenView({ slug, initial }: { slug: string; initial: StageScreen }) {
  const t = useTranslations('live');
  const { data, stale } = useLive(stageRoom(slug), useCallback(() => api<StageScreen>(`/events/${encodeURIComponent(slug)}/live/screen`), [slug]), initial);
  useWakeLock();
  return (
    <main className="grid min-h-svh gap-[4vmin] p-[4vmin] lg:grid-cols-[1fr_auto]">
      <div className="grid min-w-0 grid-rows-[auto_1fr_auto] gap-[3vh]">
        <h1 className="font-body text-[clamp(1.25rem,4vmin,3rem)] font-semibold tracking-normal break-words [font-stretch:normal]">{data.title}</h1>
        <div aria-live="polite" className="grid content-center">
          {data.poll ? <PollScreen poll={data.poll} /> : data.question ? (
            <figure><blockquote className="display text-[clamp(2.25rem,9vmin,8rem)] break-words">{data.question.text}</blockquote><figcaption className="mt-[3vh] text-[clamp(1.25rem,4vmin,3rem)] text-muted">{data.question.name || t('anon')}</figcaption></figure>
          ) : data.top.length ? (
            <section><h2 className="text-[clamp(1.75rem,6vmin,5rem)]">{t('top')}</h2><ol className="mt-[2vh] border-b border-line">{data.top.map((item) => <li key={item.id} className="grid grid-cols-[1fr_auto] gap-6 border-t border-line py-[1.6vh] text-[clamp(1.25rem,3.6vmin,3rem)]"><span className="line-clamp-2 min-w-0 break-words">{item.text}</span><span className="nums font-semibold">{item.votes}</span></li>)}</ol></section>
          ) : <p className="display text-[clamp(2.5rem,11vmin,9rem)]">{t(data.questionsOpen ? 'scan' : 'title')}</p>}
        </div>
        {stale && <Notice className="w-fit">{t('stale')}</Notice>}
      </div>
      <aside className="grid content-center justify-items-center gap-[2vh] text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- hazır SVG, emal lazım deyil */}
        <img src={data.qr} alt={t('scan')} width={480} height={480} className="w-[min(44vmin,30rem)] bg-white" />
        <p className="max-w-[18ch] text-[clamp(1.25rem,3.6vmin,2.75rem)] font-semibold">{t(data.poll?.open ? 'scanVote' : 'scan')}</p>
        <p className="text-[clamp(0.875rem,2vmin,1.5rem)] break-all text-muted">{data.url.replace(/^https?:\/\//, '')}</p>
      </aside>
    </main>
  );
}
