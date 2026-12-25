'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { useDates } from '@/lib/use-dates';
import { useNow } from '@/lib/use-now';

/** Bir saatdan az qalıbsa dəqiqə və saniyə, çoxdursa tarix. Ekran oxuyucusu hər saniyə səslənmir. */
export function HoldTimer({ until, onEnd }: { until: string; onEnd: () => void }) {
  const t = useTranslations('tickets');
  const dates = useDates();
  const now = useNow();
  const left = now === null ? null : Math.max(0, Math.floor(Date.parse(until) / 1000) - now);
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  const over = left === 0;
  useEffect(() => { if (over) end.current(); }, [over]);
  if (left === null) return <p className="min-h-7" />;
  return <p className="nums min-h-7 font-semibold text-accent">{left < 3600 ? t('left', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }) : t('leftUntil', { date: `${dates.day(until)}, ${dates.time(until)}` })}</p>;
}
