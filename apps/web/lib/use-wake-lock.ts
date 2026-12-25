import { useEffect } from 'react';

/** Ekran tədbir boyu sönməsin. Vərəq gizlənəndə brauzer kilidi açır, qayıdanda yenidən alınır. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const ask = () => {
      if (!document.hidden) void navigator.wakeLock?.request('screen').then((value) => { lock = value; }, () => undefined);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}
