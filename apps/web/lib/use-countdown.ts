import { useEffect, useRef, useState } from 'react';

/** Qalan vaxtı server deyir, brauzer yalnız sayır: cihazın saatını dəyişmək heç nə vermir. stamp dəyişəndə sayğac yenidən qurulur. */
export function useCountdown(remaining: number | null, stamp: unknown, onEnd: () => void) {
  const [left, setLeft] = useState(remaining);
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  useEffect(() => {
    if (remaining === null) return;
    const stop = performance.now() + remaining;
    const tick = () => {
      const next = Math.max(0, stop - performance.now());
      setLeft(next);
      if (next) return;
      clearInterval(timer);
      end.current();
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [remaining, stamp]);
  return remaining === null ? null : (left ?? remaining);
}

/** 5:07 və ya 1:20:07 */
export function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
