'use client';

import type { MySigning } from '@sehne/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { useLive } from '@/lib/use-live';
import { Notice } from '../ui/notice';
import { DedicationForm } from './dedication-form';

/** Bir vəziyyətdə bir cümlə: insan nə etməli olduğunu dərhal bilsin. */
function messageOf(data: MySigning) {
  if (data.state === 'CALLED') return 'called';
  if (data.state === 'DONE') return 'done';
  if (data.state === 'SKIPPED') return 'skipped';
  if (data.needsArrival) return 'arrive';
  if (!data.opened) return 'notOpened';
  if (data.paused) return 'paused';
  return data.near ? 'near' : null;
}
const LOUD = ['called', 'near'];

export function MySigningBlock({ code, initial }: { code: string; initial: MySigning }) {
  const t = useTranslations('signing');
  const dates = useDates();
  const { data, stale } = useLive(initial.slug, async () => (await api<{ signing: MySigning | null }>(`/tickets/${code}/signing`)).signing ?? initial, initial, 800);
  const message = data.slot && messageOf(data);
  const loud = message === 'called' || message === 'near' ? message : null;

  // Telefon cibdə olanda da xəbər versin: titrəyir və vərəqin adı dəyişir.
  const last = useRef(message);
  useEffect(() => {
    if (message !== last.current && message && LOUD.includes(message)) navigator.vibrate?.(message === 'called' ? [300, 150, 300, 150, 300] : 300);
    last.current = message;
  }, [message]);
  const tab = loud && t(loud === 'called' ? 'tabCalled' : 'tabNear');
  useEffect(() => {
    if (!tab) return;
    let title = document.title;
    // Səhifə yenilənəndə Next adı geri qaytarır, çağırış isə görünməlidir.
    const keep = () => {
      if (document.title === tab) return;
      title = document.title;
      document.title = tab;
    };
    keep();
    const observer = new MutationObserver(keep);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = title;
    };
  }, [tab]);

  // Açıq qalan səhifə: girişdən keçən kimi növbə QR-ın üstünə qalxır.
  const router = useRouter();
  const moved = (initial.needsArrival && !data.needsArrival) || (initial.state === 'WAITING' && data.state !== 'WAITING');
  useEffect(() => {
    if (moved) router.refresh();
  }, [moved, router]);

  if (!data.slot) return <section className="grid gap-4 border-t border-line pt-6"><h2 className="text-3xl">{t('title')}</h2><Notice>{t('holderNoSlot')}</Notice></section>;
  const waiting = data.state === 'WAITING';
  const live = waiting && data.opened && !data.needsArrival;
  return (
    <section className="grid gap-5 border-t border-line pt-6">
      <h2 className="text-3xl">{t('title')}</h2>
      <dl className="grid grid-cols-2 gap-6">
        <div><dt className="text-lg">{t('now')}</dt><dd className="display nums text-7xl sm:text-8xl">{data.current ?? '–'}</dd></div>
        <div><dt className="text-lg">{t('you')}</dt><dd className="display nums text-7xl text-accent sm:text-8xl">{data.number}</dd></div>
      </dl>
      {live && <p className="text-xl font-semibold">{data.ahead === 0 ? t('nextUp') : [data.minutes !== null && t('wait', { minutes: data.minutes }), t('ahead', { count: data.ahead })].filter(Boolean).join(', ')}</p>}
      <div role="status">{message && (loud ? <p className="bg-accent px-5 py-4 text-xl font-semibold text-on-accent">{t(message)}</p> : <Notice>{t(message)}</Notice>)}</div>
      {stale && <Notice>{t('stale')}</Notice>}
      <p>{t('slot')}: <span className="nums font-semibold">{dates.hours(data.slot)}</span>{data.book !== 'none' && <><br />{t(data.book === 'given' ? 'bookGiven' : 'bookWaiting')}</>}</p>
      {(waiting || data.state === 'SKIPPED') && <div className="max-w-xl"><DedicationForm code={code} initial={initial.dedication} /></div>}
    </section>
  );
}
