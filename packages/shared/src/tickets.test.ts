import { describe, expect, it } from 'vitest';
import { DEMO_CARDS, priceOrder, promoInputSchema, splitTotal, wrongAnswers } from './tickets.js';

describe('qiymət', () => {
  it('endirim qəpiyə qədər dəqiqdir və cəmi keçmir', () => {
    expect(priceOrder([{ price: 1999, quantity: 3 }], { kind: 'PERCENT', value: 33 })).toEqual({ subtotal: 5997, discount: 1979, total: 4018 });
    expect(priceOrder([{ price: 500, quantity: 1 }], { kind: 'AMOUNT', value: 900 })).toEqual({ subtotal: 500, discount: 500, total: 0 });
    expect(priceOrder([{ price: 500, quantity: 2 }], null).total).toBe(1000);
  });

  it('biletlərə bölünən məbləğin cəmi həmişə ödəniləndir', () => {
    for (const [prices, total] of [[[1000, 1000, 1000], 2999], [[333, 333, 334], 7], [[0, 0], 0], [[5000, 0, 1], 4000]] as const) {
      const parts = splitTotal([...prices], total);
      expect(parts.reduce((sum, part) => sum + part, 0)).toBe(total);
      expect(parts.every((part, index) => part >= 0 && part <= prices[index]!)).toBe(true);
    }
  });
});

it('sınaq kartları real kart nömrəsi formasındadır (Luhn)', () => {
  for (const { number } of DEMO_CARDS) {
    const sum = [...number].reverse().reduce((total, digit, index) => total + (index % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][Number(digit)]! : Number(digit)), 0);
    expect(sum % 10).toBe(0);
  }
});

it('100%-dən çox endirim qəbul olunmur', () => {
  const base = { code: 'yaz-20', eventId: null, kind: 'PERCENT', maxUses: null, active: true };
  expect(promoInputSchema.safeParse({ ...base, value: 101 }).success).toBe(false);
  expect(promoInputSchema.parse({ ...base, value: 20 }).code).toBe('YAZ-20');
});

it('sualların cavabı növünə görə yoxlanır', () => {
  const list = [{ id: 'a', kind: 'CHOICE' as const, required: false, options: [1, 2] }, { id: 'b', kind: 'YES_NO' as const, required: true, options: [] }];
  expect(wrongAnswers(list, { b: 'yes' })).toEqual([]);
  expect(wrongAnswers(list, { a: '2', b: 'bəlkə' })).toEqual(['a', 'b']);
  expect(wrongAnswers(list, {})).toEqual(['b']);
});
