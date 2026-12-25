'use client';

import { type RefObject, useEffect, useState } from 'react';

/** 0-1 arası dəyər və onu dinləyən səhnələr. React yenidən çəkilmir, hər piksel üçün state dəyişmir. */
export type Progress = { current: number; set: (value: number) => void; listen: (listener: () => void) => () => void };

export function createProgress(initial = 0): Progress {
  const listeners = new Set<() => void>();
  return {
    current: initial,
    set(value) {
      if (value === this.current) return;
      this.current = value;
      for (const listener of listeners) listener();
    },
    listen(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function useScroll(target: RefObject<HTMLElement | null>, measure: (element: HTMLElement) => number, onChange?: (element: HTMLElement, value: number) => void) {
  const [progress] = useState(() => createProgress());
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      progress.set(measure(element));
      onChange?.(element, progress.current);
    };
    const schedule = () => { frame ||= requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [target, progress, measure, onChange]);
  return progress;
}

const through = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  const distance = rect.height - window.innerHeight;
  return distance > 0 ? clamp(-rect.top / distance) : 0;
};
const paint = (element: HTMLElement, value: number) => {
  element.style.setProperty('--p', value.toFixed(4));
  // Görünməyən linkə klaviatura ilə düşmək olmasın.
  element.dataset.open = String(value > 0.62);
};
/** Hündür bölmənin içində nə qədər irəliləyib: həm --p CSS dəyişəni, həm 3D üçün. */
export const useScrollProgress = (target: RefObject<HTMLElement | null>) => useScroll(target, through, paint);

/** Obyekt ekranın altından görünəndə 0, ortasına çatanda 1. Səhifə başındadırsa, bir az açıq başlayır. */
const reveal = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  const start = window.innerHeight * 0.85;
  return clamp((start - (rect.top + rect.height * 0.5)) / (window.innerHeight * 0.45));
};
export const useRevealProgress = (target: RefObject<HTMLElement | null>) => useScroll(target, reveal);

/** Siçanın ekrandakı yeri, -1 ilə 1 arası. Canvas-ın üstündə mətn olanda da işləyir. */
export const pointer = { x: 0, y: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = 1 - (event.clientY / window.innerHeight) * 2;
  }, { passive: true });
}
