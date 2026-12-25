import { expect, it } from 'vitest';
import { bakuDate, bakuDay, fromBakuInput, toBakuInput } from './baku-date';

it('UTC gecəyarısından əvvəl Bakıda artıq növbəti gündür', () => {
  expect(bakuDate('2026-12-31T20:30:00Z')).toEqual({ year: 2027, weekday: 'Fri', day: 1, month: '1', time: '00:30' });
});

it('tarix sahəsi Bakı vaxtı ilə işləyir, brauzerin saatından asılı deyil', () => {
  expect(fromBakuInput('2027-02-13T00:30')).toBe('2027-02-12T20:30:00.000Z');
  expect(toBakuInput('2027-02-12T20:30:00.000Z')).toBe('2027-02-13T00:30');
  expect(bakuDay('2027-02-12T20:30:00Z')).toBe('2027-02-13');
  expect([fromBakuInput(''), toBakuInput(null)]).toEqual([null, '']);
});
