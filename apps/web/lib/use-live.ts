'use client';

import { LIVE_CHANGED, LIVE_JOIN, LIVE_PATH } from '@sehne/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

const POLL = 10_000;

/**
 * Canlı məlumat: "dəyişdi" siqnalı gələndə yenidən oxuyur. Siqnal kəsilsə belə, 10 saniyədən bir özü yoxlayır.
 * spread: yüzlərlə telefon serverə eyni anda düşməsin deyə oxunuş bu qədər millisaniyəyə yayılır.
 */
export function useLive<T>(slug: string, load: () => Promise<T>, initial: T, spread = 0) {
  const [data, setData] = useState(initial);
  const [stale, setStale] = useState(false);
  const loader = useRef(load);
  const turn = useRef(0);
  useEffect(() => {
    loader.current = load;
  });
  const refresh = useCallback(async () => {
    // Gec gələn köhnə cavab yenisini əvəz etməsin.
    const mine = ++turn.current;
    const result = await loader.current().then((value) => ({ value }), () => null);
    if (mine !== turn.current) return;
    if (result) setData(result.value);
    setStale(!result);
  }, []);
  const replace = useCallback((next: T) => {
    turn.current++;
    setData(next);
    setStale(false);
  }, []);
  useEffect(() => {
    let closed = false;
    let socket: Socket | undefined;
    let delayed: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(delayed);
      delayed = setTimeout(() => void refresh(), Math.random() * spread);
    };
    void import('socket.io-client').then(({ io }) => {
      if (closed) return;
      socket = io({ path: LIVE_PATH, addTrailingSlash: false, transports: ['websocket', 'polling'] });
      socket.on('connect', () => {
        socket!.emit(LIVE_JOIN, slug);
        soon();
      });
      socket.on(LIVE_CHANGED, soon);
    }, () => undefined);
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(visible, POLL);
    document.addEventListener('visibilitychange', visible);
    return () => {
      closed = true;
      clearTimeout(delayed);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      socket?.close();
    };
  }, [slug, spread, refresh]);
  return { data, stale, refresh, replace };
}
