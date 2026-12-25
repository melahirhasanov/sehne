import { certificateFor } from '@sehne/shared';
import { describe, expect, it } from 'vitest';
import { type AchievementFacts, achievementsOf, topicPercents } from '../src/courses/achievements.js';
import { dueDay, monthAmount, monthRange } from '../src/finance/billing.js';

const day = (value: number) => new Date(Date.UTC(2026, 0, value));
const NONE: AchievementFacts = { works: [], attendance: [], practice: [], certificates: [] };
const work = (at: number, percent: number | null, extra: Partial<AchievementFacts['works'][number]> = {}): AchievementFacts['works'][number] => ({ category: 'QUIZ', quiz: true, dueAt: day(at), submittedAt: day(at), percent, at: day(at), ...extra });
const get = (facts: Partial<AchievementFacts>, key: string) => achievementsOf({ ...NONE, ...facts }).find((item) => item.key === key)!;

describe('aylıq haqq', () => {
  it('tam ayda tam məbləğ, yarımçıq ayda dərslərə görə', () => {
    expect(monthAmount(8000, 8, 2, 8)).toBe(8000);
    expect(monthAmount(8000, 9, 2, 9)).toBe(8000);
    expect(monthAmount(8000, 4, 2, 8)).toBe(4000);
    // Qrup ayın sonunda başlayıb: ayda cəmi 2 dərs var, tam ayın dörddə biridir.
    expect(monthAmount(8000, 2, 2, 2)).toBe(2000);
    expect(monthAmount(8000, 0, 2, 8)).toBe(0);
    expect(monthAmount(8000, 0, 0, 0)).toBe(0);
    expect(monthAmount(1000, 1, 1, 3)).toBe(250);
  });
  it('son gün keçibsə beş gün verilir, kurs başlamayıbsa başladığı gün', () => {
    expect(dueDay('2026-03', 10, '2026-03-01', '2026-01-01')).toBe('2026-03-10');
    expect(dueDay('2026-03', 5, '2026-03-20', '2026-01-01')).toBe('2026-03-25');
    expect(dueDay('2026-03', 5, '2026-03-01', '2026-03-16')).toBe('2026-03-16');
  });
  it('ay Bakı vaxtı ilə bölünür', () => {
    expect(monthRange('2026-12')).toEqual({ from: new Date('2026-11-30T20:00:00Z'), to: new Date('2026-12-31T20:00:00Z') });
  });
});

describe('sənədin növü', () => {
  it('bal həddə görə seçilir', () => {
    const rules = { passPercent: 60, diplomaPercent: 85 };
    expect([null, 59, 60, 84, 85, 100].map((value) => certificateFor(value, rules))).toEqual([null, null, 'COURSE', 'COURSE', 'DIPLOMA', 'DIPLOMA']);
  });
});

describe('nailiyyətlər', () => {
  it('yeni şagirdin heç nəyi yoxdur, amma hamısı görünür', () => {
    const list = achievementsOf(NONE);
    expect(list).toHaveLength(9);
    expect(list.every((item) => item.earnedAt === null && item.now === 0)).toBe(true);
  });
  it('dalbadal beş dərs: qayıb sıranı qırır, üzrlü qayıb qırmır', () => {
    const marks = (...list: ('PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED')[]) => ({ attendance: list.map((status, index) => ({ status, at: day(index + 1) })) });
    expect(get(marks('PRESENT', 'PRESENT', 'ABSENT', 'PRESENT', 'PRESENT', 'PRESENT'), 'attend_5')).toMatchObject({ earnedAt: null, now: 3 });
    expect(get(marks('PRESENT', 'LATE', 'EXCUSED', 'PRESENT', 'PRESENT', 'PRESENT'), 'attend_5')).toMatchObject({ earnedAt: day(6).toISOString(), now: 5 });
  });
  it('irəliləyiş eyni növ işdə sayılır, gec verilən iş vaxtında sayılmır', () => {
    expect(get({ works: [work(1, 50), work(2, 70)] }, 'comeback').earnedAt).toBe(day(2).toISOString());
    expect(get({ works: [work(1, 50), work(2, 90, { category: 'ASSIGNMENT', quiz: false })] }, 'comeback').earnedAt).toBeNull();
    expect(get({ works: [work(1, 50, { submittedAt: day(3) })] }, 'on_time_5').now).toBe(0);
    expect(get({ works: [work(1, 100)] }, 'perfect_quiz').earnedAt).not.toBeNull();
    expect(get({ works: [work(1, 100, { quiz: false })] }, 'perfect_quiz').earnedAt).toBeNull();
  });
  it('mövzunun faizi cavabların ortasıdır, mövzusuz sual sayılmır', () => {
    expect(topicPercents([{ topic: 'A', share: 1 }, { topic: 'A', share: 0 }, { topic: 'A', share: 0.5 }, { topic: '', share: 1 }])).toEqual([{ topic: 'A', percent: 50, answers: 3 }]);
  });
});
