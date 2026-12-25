import { expect, test } from 'vitest';
import { ticks } from './ticks';

test('ən böyük qiymət həmişə oxun içində qalır, addımlar bərabərdir', () => {
  for (const max of [0, 1, 99, 100, 4_900, 123_456, 9_999_999]) {
    const list = ticks(max);
    expect(list[0]).toBe(0);
    expect(list.at(-1)).toBeGreaterThanOrEqual(max);
    expect(list.length).toBeGreaterThan(1);
    expect(list.length).toBeLessThan(7);
    expect(new Set(list.slice(1).map((value, index) => value - list[index]!)).size).toBe(1);
  }
  expect(ticks(18_000)).toEqual([0, 5_000, 10_000, 15_000, 20_000]);
});
