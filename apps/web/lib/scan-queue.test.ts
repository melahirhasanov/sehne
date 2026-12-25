import type { Scan } from '@sehne/shared';
import { expect, it } from 'vitest';
import { ApiFailure } from './api';
import { flushQueue, type QueuedScan } from './scan-queue';

const item = (code: string): QueuedScan => ({ code, clientId: code, scannedAt: '2026-12-24T15:00:00Z' });
const ok: Scan = { result: 'ok', holder: 'A', type: 'B', at: null, event: null };

it('əlaqə kəsiləndə qalanlar sırası ilə növbədə qalır, heç nə itmir', async () => {
  const seen: string[] = [];
  const left = await flushQueue([item('1'), item('2'), item('3')], async ({ code }) => {
    if (code === '2') throw new ApiFailure(0, 'NETWORK', '');
    return ok;
  }, ({ code }) => seen.push(code));
  expect(seen).toEqual(['1']);
  expect(left.map((entry) => entry.code)).toEqual(['2', '3']);
});

it('serverin qəti rəddi növbəni bağlamır', async () => {
  const results: [string, boolean][] = [];
  const left = await flushQueue([item('1'), item('2')], async ({ code }) => {
    if (code === '1') throw new ApiFailure(409, 'EVENT_CLOSED', '');
    return ok;
  }, ({ code }, _, good) => results.push([code, good]));
  expect(results).toEqual([['1', false], ['2', true]]);
  expect(left).toEqual([]);
});
