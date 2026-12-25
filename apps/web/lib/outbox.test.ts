import type { AnswerValue } from '@sehne/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiFailure } from './api';
import { createOutbox, type SaveState } from './outbox';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key) };
};
function setup(storage = memory()) {
  const server: Record<string, AnswerValue> = {};
  const net = { error: null as Error | null, calls: 0 };
  const states: SaveState[] = [];
  const onReject = vi.fn();
  const box = createOutbox({ key: 'k', storage, onState: (state) => states.push(state), send: async (answers) => {
    net.calls++;
    await Promise.resolve();
    if (net.error) throw net.error;
    for (const { questionId, value } of answers) server[questionId] = value;
  } });
  box.rejected(onReject);
  return { box, server, net, states, onReject, storage };
}
const offline = new ApiFailure(0, 'NETWORK', 'yoxdur');
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('internet kəsilir, cavab cihazda qalır və bağlantı qayıdanda özü gedir', async () => {
  const { box, server, net, states, storage } = setup();
  net.error = offline;
  box.put('a', 'bir');
  await vi.advanceTimersByTimeAsync(600);
  expect(server).toEqual({});
  expect(states.at(-1)).toBe('offline');
  expect(storage.getItem('k')).toContain('bir');
  net.error = null;
  await vi.advanceTimersByTimeAsync(3100);
  expect(server).toEqual({ a: 'bir' });
  expect(states.at(-1)).toBe('saved');
  expect(storage.getItem('k')).toBeNull();
});

it('internetsiz bağlanan səhifə yenidən açılanda göndərilməmiş cavabı bərpa edir', async () => {
  const first = setup();
  first.net.error = offline;
  first.box.put('a', ['x', 'y']);
  await vi.advanceTimersByTimeAsync(600);
  first.box.pause();
  const second = setup(first.storage);
  expect(second.box.unsent()).toEqual({ a: ['x', 'y'] });
  expect(await second.box.flush()).toBe(true);
  expect(second.server).toEqual({ a: ['x', 'y'] });
});

it('göndərilərkən dəyişən cavabın son variantı serverə çatır', async () => {
  const { box, server } = setup();
  box.put('a', 'köhnə');
  const sending = box.flush();
  box.put('a', 'yeni');
  await sending;
  expect(server).toEqual({ a: 'yeni' });
});

it('server rədd edəndə təkrar göndərmir', async () => {
  const { box, net, onReject } = setup();
  net.error = new ApiFailure(409, 'ATTEMPT_OVER', 'vaxt bitib');
  box.put('a', 'gec');
  expect(await box.flush()).toBe(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(net.calls).toBe(1);
  expect(onReject).toHaveBeenCalledOnce();
  expect(box.unsent()).toEqual({});
});
