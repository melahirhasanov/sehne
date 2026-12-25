import type { Scan } from '@sehne/shared';
import { ApiFailure } from './api';

export type QueuedScan = { code: string; clientId: string; scannedAt: string };
const key = (eventId: string) => `sehne-scan-${eventId}`;

/** İnternet kəsiləndə oxunan kodlar telefonda qalır, səhifə bağlanıb açılsa da itmir. */
export function readQueue(eventId: string): QueuedScan[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(eventId)) ?? '[]');
    return Array.isArray(list) ? (list as QueuedScan[]) : [];
  } catch {
    return [];
  }
}
export function writeQueue(eventId: string, list: QueuedScan[]) {
  if (list.length) localStorage.setItem(key(eventId), JSON.stringify(list));
  else localStorage.removeItem(key(eventId));
}

/** Server cavab vermirsə və ya giriş bitibsə, kod növbədə qalmalıdır. */
export const shouldKeep = (error: unknown) => error instanceof ApiFailure && (error.status === 0 || error.status === 401 || error.status >= 500);

/** Sıra ilə göndərir. İlk əlaqə xətasında dayanır, qalanlar növbədə qalır. */
export async function flushQueue(list: QueuedScan[], send: (item: QueuedScan) => Promise<Scan>, onResult: (item: QueuedScan, result: Scan | unknown, ok: boolean) => void): Promise<QueuedScan[]> {
  const left = [...list];
  while (left.length) {
    const item = left[0]!;
    try {
      onResult(item, await send(item), true);
    } catch (error) {
      if (shouldKeep(error)) return left;
      onResult(item, error, false);
    }
    left.shift();
  }
  return left;
}
