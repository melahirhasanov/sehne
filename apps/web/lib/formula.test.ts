import { expect, it } from 'vitest';
import { hasFormula, splitFormula } from './formula';

it('formulanı mətndən ayırır, qiyməti formula saymır', () => {
  expect(splitFormula('Tap: $x^2 = 4$, sonra $\\sqrt{x}$.')).toEqual(['Tap: ', 'x^2 = 4', ', sonra ', '\\sqrt{x}', '.']);
  expect(hasFormula('Kitab 5$, dəftər 10$ tutur')).toBe(false);
  expect(hasFormula('adi mətn')).toBe(false);
});
