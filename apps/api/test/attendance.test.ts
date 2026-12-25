import { DEFAULT_POLICY } from '@sehne/shared';
import { describe, expect, it } from 'vitest';
import { judge, judgeScan, mergeSpans, suggest, timeInside } from '../src/courses/attendance.js';

const RULES = DEFAULT_POLICY.presence;
const M = 60_000;
const T0 = Date.parse('2026-12-24T10:00:00Z');
const at = (minute: number) => new Date(T0 + minute * M);
const span = (from: number, to: number) => ({ from: T0 + from * M, to: T0 + to * M });
const lesson = (extra: object = {}) => ({ startsAt: at(0), endsAt: at(60), roomOpenedAt: at(-5), roomClosedAt: null, qrAt: null, ...extra });
const guest = (extra: object = {}) => ({ askedAt: null, scannedAt: null, reasonOk: null, ...extra });
const stay = (from: number, to: number | null) => ({ joinedAt: at(from), leftAt: to === null ? null : at(to) });
const after = T0 + 90 * M;

describe('vaxt aralıqları', () => {
  it('iki cihazın üst-üstə düşən vaxtı bir dəfə sayılır', () => {
    expect(mergeSpans([span(20, 40), span(0, 30), span(50, 60)])).toEqual([span(0, 40), span(50, 60)]);
    expect(timeInside([span(0, 60), span(10, 50)], span(0, 60))).toBe(60 * M);
  });
  it('dərsdən əvvəlki və sonrakı vaxt sayılmır', () => {
    expect(timeInside([span(-20, 10), span(55, 90)], span(0, 60))).toBe(15 * M);
    expect(timeInside([span(-20, -10)], span(0, 60))).toBe(0);
  });
});

describe('status qaydaları', () => {
  const judged = (arrived: number | null, percent: number) => judge({ arrivedAt: arrived === null ? null : T0 + arrived * M, percent, startedAt: T0 }, RULES);
  it.each([
    [null, 0, 'ABSENT'],
    [0, 24.9, 'ABSENT'],
    [30, 20, 'ABSENT'], // həm gec, həm az: əvvəl qayıb yoxlanır
    [0, 25, 'LEFT_EARLY'],
    [10, 80, 'PRESENT'], // düz 10 dəqiqə hələ gecikmə deyil
    [10.01, 80, 'LATE'],
    [20, 40, 'LATE'], // gec gəlib tez çıxan: gecikdi
    [0, 74.9, 'LEFT_EARLY'],
    [0, 75, 'PRESENT'],
  ])('%s dəqiqədə gəlib, %s%% qalıb: %s', (arrived, percent, status) => expect(judged(arrived, percent)).toBe(status));
  it('QR-da yalnız gəliş vaxtına baxılır', () => {
    expect(judgeScan(T0 - 5 * M, T0, RULES)).toBe('PRESENT');
    expect(judgeScan(T0 + 11 * M, T0, RULES)).toBe('LATE');
  });
});

describe('təklif', () => {
  it('dərs gedəndə təklif yoxdur, yalnız vaxt görünür', () => {
    expect(suggest(lesson(), guest(), [stay(0, null)], RULES, T0 + 30 * M)).toEqual({ suggestion: null, presence: { at: at(0).toISOString(), minutes: 30, percent: 100, via: 'room' } });
  });
  it('bağlantısı kəsilib qayıdan şagird tam iştirak etmiş sayılır', () => {
    expect(suggest(lesson(), guest(), [stay(-2, 20), stay(21, 40), stay(40, 61)], RULES, after)).toMatchObject({ suggestion: 'PRESENT', presence: { percent: 98 } });
  });
  it('gözləmə otağında keçən vaxt gecikmə deyil', () => {
    expect(suggest(lesson(), guest({ askedAt: at(1) }), [stay(13, 60)], RULES, after).suggestion).toBe('PRESENT');
    expect(suggest(lesson(), guest({ askedAt: at(12) }), [stay(13, 60)], RULES, after).suggestion).toBe('LATE');
  });
  it('müəllim otağı gec açıb tez bağlayıbsa, şagird cəzalanmır', () => {
    expect(suggest(lesson({ roomOpenedAt: at(15), roomClosedAt: at(45) }), guest(), [stay(16, 45)], RULES, T0 + 46 * M)).toMatchObject({ suggestion: 'PRESENT', presence: { percent: 97 } });
  });
  it('otaq dərsdən əvvəl bağlanıbsa, heç kim qayıb olmur', () => {
    expect(suggest(lesson({ roomClosedAt: at(-1) }), guest(), [], RULES, after).suggestion).toBeNull();
  });
  it('qoşulmayan qayıbdır, səbəbi qəbul olunan üzrlüdür, otaqsız və QR-sız dərsdə təklif yoxdur', () => {
    expect(suggest(lesson(), undefined, [], RULES, after).suggestion).toBe('ABSENT');
    expect(suggest(lesson(), guest({ reasonOk: true }), [], RULES, after).suggestion).toBe('EXCUSED');
    expect(suggest(lesson(), guest({ reasonOk: true }), [stay(0, 60)], RULES, after).suggestion).toBe('PRESENT');
    expect(suggest(lesson({ roomOpenedAt: null }), undefined, [], RULES, after).suggestion).toBeNull();
    expect(suggest(lesson({ roomOpenedAt: null, qrAt: at(0) }), undefined, [], RULES, after).suggestion).toBe('ABSENT');
    expect(suggest(lesson({ roomOpenedAt: null, qrAt: at(0) }), undefined, [], RULES, T0 + 30 * M).suggestion).toBeNull();
  });
});
