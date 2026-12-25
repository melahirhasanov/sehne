import { expect, it } from 'vitest';
import { aznText, parseAzn } from './money';

it('manat qəpiyə dəqiq çevrilir', () => {
  expect(['15', '15,5', '19.99', '0', '1 200', '1,15'].map(parseAzn)).toEqual([1500, 1550, 1999, 0, 120000, 115]);
  for (const wrong of ['', '-5', '1,999', 'on']) expect(parseAzn(wrong)).toBeNaN();
  expect([1500, 1550, 0, Number.NaN].map(aznText)).toEqual(['15', '15,50', '0', '']);
});
