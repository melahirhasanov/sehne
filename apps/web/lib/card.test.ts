import { expect, it } from 'vitest';
import { expiryText, groupDigits, isLiveExpiry, scenarioOf } from './card';

it('yalnız siyahıdakı sınaq kartları tanınır', () => {
  expect(scenarioOf('4242 4242 4242 4242')).toBe('success');
  expect(scenarioOf('4000 0000 0000 0002')).toBe('declined');
  expect(scenarioOf('4000 0000 0000 9995')).toBe('insufficient');
  // Luhn qaydasına uyğun, amma siyahıda olmayan nömrə
  expect(scenarioOf('5555 5555 5555 4444')).toBeNull();
  expect(scenarioOf('')).toBeNull();
});

it('nömrə və tarix yazılarkən bölünür', () => {
  expect(groupDigits('4242-4242x42424242 99')).toBe('4242 4242 4242 4242');
  expect([expiryText('1'), expiryText('123'), expiryText('12/30')]).toEqual(['1', '12/3', '12/30']);
});

it('bitmiş kart qəbul olunmur, cari ay qəbul olunur', () => {
  const today = new Date(2026, 11, 24);
  expect(isLiveExpiry('12/26', today)).toBe(true);
  expect(isLiveExpiry('11/26', today)).toBe(false);
  expect(isLiveExpiry('13/30', today)).toBe(false);
});
