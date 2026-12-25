import { describe, expect, it } from 'vitest';
import { formatAzn } from './index.js';

describe('formatAzn', () => {
  it.each([
    [0, '0 ₼'],
    [1500, '15 ₼'],
    [1505, '15,05 ₼'],
    [123456789, '1 234 567,89 ₼'],
    [-250, '-2,50 ₼'],
  ])('%i qəpik', (value, expected) => {
    expect(formatAzn(value).replaceAll('\u00a0', ' ')).toBe(expected);
  });

  it('kəsr qəpiyi rədd edir', () => {
    expect(() => formatAzn(10.5)).toThrow(RangeError);
  });
});
