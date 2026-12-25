import { useSyncExternalStore } from 'react';

const subscribe = (notify: () => void) => {
  const timer = setInterval(notify, 1000);
  return () => clearInterval(timer);
};
const now = () => Math.floor(Date.now() / 1000);
const unknown = () => null;

/** Saniyə ilə indi. Serverdə null: iki tərəfin saatı fərqli olanda səhifə titrəməsin. */
export const useNow = () => useSyncExternalStore(subscribe, now, unknown);
