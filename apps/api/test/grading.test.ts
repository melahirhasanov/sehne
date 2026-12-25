import { DEFAULT_POLICY, policySchema, showScore } from '@sehne/shared';
import { describe, expect, it } from 'vitest';
import { attendancePercent, attentionOf, averageOf, averageOfStudents, categoryScores, countedPercent, latePenalty, progressOf, type Result, workPercent, workState } from '../src/courses/grading.js';
import { lessonSlots } from '../src/courses/schedule.js';

const NOW = new Date('2027-02-10T12:00:00Z');
const at = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const { weights, attendance } = DEFAULT_POLICY;
const result = (category: Result['category'], percent: number, day = -1): Result => ({ category, percent, at: at(day) });
const nothing = { submittedAt: null, returnedAt: null, percent: null, excused: false };

describe('D7: kateqoriya və şagird ortalaması', () => {
  it('susmaya görə çəkilər 25, 25, 40, 10-dur', () => expect(weights).toEqual({ QUIZ: 25, ASSIGNMENT: 25, EXAM: 40, ATTENDANCE: 10 }));
  it('kateqoriya balı nəticələrin ortasıdır, nəticəsiz kateqoriya boşdur', () => {
    expect(categoryScores([result('QUIZ', 80), result('QUIZ', 60), result('EXAM', 90)])).toEqual({ QUIZ: 70, ASSIGNMENT: null, EXAM: 90, ATTENDANCE: null });
  });
  it('dörd kateqoriya çəkiyə görə birləşir', () => {
    // 80×25 + 60×25 + 90×40 + 100×10 = 8100
    expect(averageOf([result('QUIZ', 80), result('ASSIGNMENT', 60), result('EXAM', 90), result('ATTENDANCE', 100)], weights)).toBeCloseTo(81);
  });
  it('nəticəsi olmayan kateqoriya hesaba qatılmır, 0 da sayılmır', () => {
    // (80×25 + 100×10) / 35
    expect(averageOf([result('QUIZ', 80), result('ATTENDANCE', 100)], weights)).toBeCloseTo(3000 / 35);
  });
  it('heç nəticə yoxdursa, ortalama yoxdur', () => expect(averageOf([], weights)).toBeNull());
  it('çəkisi 0 olan kateqoriya nəticəni dəyişmir və tək qalanda ortalama vermir', () => {
    const own = { ...weights, ATTENDANCE: 0 };
    expect(averageOf([result('QUIZ', 50), result('ATTENDANCE', 0)], own)).toBe(50);
    expect(averageOf([result('ATTENDANCE', 0)], own)).toBeNull();
  });
  it('0 bal nəticədir, boşluq deyil', () => expect(averageOf([result('QUIZ', 0), result('EXAM', 100)], weights)).toBeCloseTo(4000 / 65));
  it('çəkilərin cəmi 100 olmalıdır', () => {
    expect(policySchema.safeParse(DEFAULT_POLICY).success).toBe(true);
    expect(policySchema.safeParse({ ...DEFAULT_POLICY, weights: { ...weights, QUIZ: 30 } }).success).toBe(false);
  });
});

describe('D7: verilməmiş, üzrlü və yoxlanmamış iş', () => {
  const work = { online: true, dueAt: at(-1) };
  const joined = at(-30);
  it('vaxtı keçmiş və verilməmiş iş 0 sayılır', () => {
    expect(workState(work, null, joined, NOW)).toBe('missing');
    expect(countedPercent('missing', null)).toBe(0);
  });
  it('vaxtı keçməyən iş hesabda yoxdur', () => {
    expect(workState({ ...work, dueAt: at(1) }, null, joined, NOW)).toBe('open');
    expect(countedPercent('open', null)).toBeNull();
  });
  it('üzrlü iş hesabdan çıxır, vaxtı keçsə də', () => {
    expect(workState(work, { ...nothing, excused: true }, joined, NOW)).toBe('excused');
    expect(countedPercent('excused', null)).toBeNull();
  });
  it('yoxlanmamış iş gözləyir və hesaba düşmür, gec verilsə də', () => {
    expect(workState(work, { ...nothing, submittedAt: at(0) }, joined, NOW)).toBe('pending');
    expect(countedPercent('pending', null)).toBeNull();
  });
  it('geri qaytarılan iş 0 olmur, şagirdi gözləyir', () => {
    expect(workState(work, { ...nothing, submittedAt: at(-2), returnedAt: at(-1) }, joined, NOW)).toBe('returned');
    expect(countedPercent('returned', null)).toBeNull();
  });
  it('yoxlanan iş öz faizi ilə sayılır, 0 da daxil', () => {
    expect(workState(work, { ...nothing, percent: 0 }, joined, NOW)).toBe('graded');
    expect(countedPercent('graded', 0)).toBe(0);
  });
  it('qrupa sonradan qoşulan köhnə işə görə 0 almır', () => expect(workState(work, null, at(0), NOW)).toBe('skipped'));
  it('kağız üzərindəki iş bal yazılana qədər gözləyir', () => expect(workState({ ...work, online: false }, null, joined, NOW)).toBe('pending'));
});

describe('gecikmə qaydası', () => {
  const rule = { dueAt: at(0), latePolicy: 'PENALTY' as const, latePenalty: 10, maxPoints: 20 };
  it('hər başlanan gün üçün çıxılır, qazanılan baldan', () => {
    expect(latePenalty(rule, at(0))).toBe(0);
    expect(latePenalty(rule, new Date(at(0).getTime() + 1))).toBe(10);
    expect(latePenalty(rule, at(1.5))).toBe(20);
    expect(latePenalty(rule, at(40))).toBe(100);
    expect(workPercent(16, rule, at(0.5))).toBeCloseTo(72);
    expect(workPercent(16, rule, at(40))).toBe(0);
  });
  it('başqa qaydada və vaxtında veriləndə çıxılmır', () => {
    expect(workPercent(16, { ...rule, latePolicy: 'ACCEPT' }, at(3))).toBe(80);
    expect(workPercent(16, rule, null)).toBe(80);
  });
});

describe('D7: davamiyyət, qrup və kurs, şkala', () => {
  it('davamiyyət balları qrupda dəyişir, üzrlü hesabdan çıxır', () => {
    expect((['PRESENT', 'LATE', 'LEFT_EARLY', 'ABSENT', 'EXCUSED'] as const).map((status) => attendancePercent(status, attendance))).toEqual([100, 70, 50, 0, null]);
    expect(attendancePercent('LATE', { ...attendance, LATE: 85 })).toBe(85);
  });
  it('qrupun ortalaması yalnız qiyməti olan şagirdlərin ortasıdır', () => {
    expect(averageOfStudents([90, null, 60])).toBe(75);
    expect(averageOfStudents([null])).toBeNull();
  });
  it('kursun ortalaması qrup ortalamalarının ortası deyil', () => {
    const [big, small] = [[100, 100, 100], [40]];
    expect(averageOfStudents([...big, ...small])).toBe(85);
    expect((averageOfStudents(big)! + averageOfStudents(small)!) / 2).toBe(70);
  });
  it('şkala yalnız göstərişi dəyişir', () => {
    expect([showScore(86, 'FIVE'), showScore(86, 'TEN'), showScore(86.25, 'HUNDRED')]).toEqual(['4,3', '8,6', '86,3']);
    expect([showScore(100, 'FIVE'), showScore(0, 'TEN')]).toEqual(['5', '0']);
  });
});

it('inkişaf hər gündən sonrakı ortalamanı göstərir, gün Bakı vaxtı ilədir', () => {
  const night = { category: 'QUIZ' as const, percent: 40, at: new Date('2027-02-01T21:00:00Z') };
  expect(progressOf([result('EXAM', 90), night, { ...night, percent: 60 }], weights)).toEqual([{ day: '2027-02-02', average: 50 }, { day: '2027-02-09', average: (50 * 25 + 90 * 40) / 65 }]);
});

it('diqqət: ardıcıl 2 qayıb, 3 verilməmiş iş, kəskin düşmə', () => {
  const calm = { attendance: ['ABSENT', 'PRESENT', 'ABSENT'] as const, missing: 2, results: [], weights };
  expect(attentionOf(calm, NOW)).toEqual([]);
  expect(attentionOf({ ...calm, attendance: ['PRESENT', 'ABSENT', 'ABSENT'], missing: 3 }, NOW)).toEqual([{ kind: 'absent', count: 2 }, { kind: 'missing', count: 3 }]);
  const results = [result('QUIZ', 90, -50), result('QUIZ', 90, -45), result('QUIZ', 90, -40), result('QUIZ', 10), result('QUIZ', 20)];
  expect(attentionOf({ ...calm, results }, NOW)).toEqual([{ kind: 'drop', count: 30 }]);
});

it('cədvəl Bakı günü və saatı ilə dərslərə çevrilir', () => {
  const rule = { start: '01:00', end: '02:30', place: 'Otaq 1', link: '' };
  // 2027-02-08 bazar ertəsidir, 14-ü bazar
  const slots = lessonSlots([{ ...rule, weekday: 1 }, { ...rule, weekday: 7 }], '2027-02-08', '2027-02-15');
  expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual(['2027-02-07T21:00:00.000Z', '2027-02-13T21:00:00.000Z', '2027-02-14T21:00:00.000Z']);
  expect(slots[0]!.endsAt.toISOString()).toBe('2027-02-07T22:30:00.000Z');
});
