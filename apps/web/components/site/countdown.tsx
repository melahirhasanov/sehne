'use client';

import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';

const MINUTE = 60_000;
const subscribe = (notify: () => void) => {
  const timer = setInterval(notify, 5000);
  return () => clearInterval(timer);
};
const now = () => Math.floor(Date.now() / MINUTE);
const unknown = () => null;

/** Serverdə boşdur, brauzerdə hər dəqiqə yenilənir. Ekran oxuyucusu hər dəqiqə səslənməsin deyə canlı elan deyil. */
export function Countdown({ startsAt, endsAt }: { startsAt: string; endsAt: string }) {
  const t = useTranslations('countdown');
  const minute = useSyncExternalStore(subscribe, now, unknown);
  if (minute === null) return <p className="min-h-7" />;
  const left = Math.ceil(Date.parse(startsAt) / MINUTE) - minute;
  if (left <= 0) return <p className="min-h-7 font-semibold text-accent">{minute * MINUTE < Date.parse(endsAt) ? t('live') : t('over')}</p>;
  const [days, hours, minutes] = [Math.floor(left / 1440), Math.floor(left / 60) % 24, left % 60];
  const parts = days > 0 ? [t('days', { count: days }), hours > 0 && t('hours', { count: hours })] : [hours > 0 && t('hours', { count: hours }), minutes > 0 && t('minutes', { count: minutes })];
  return <p className="nums min-h-7 font-semibold text-accent">{t('left', { time: parts.filter(Boolean).join(' ') })}</p>;
}
