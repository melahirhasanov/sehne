import { expect, it } from 'vitest';
import { assignmentInputSchema, DEFAULT_POLICY, groupInputSchema, joinSchema, scoresInputSchema } from './courses.js';

const work = { title: 'Esse', text: '', category: 'ASSIGNMENT', online: true, dueAt: '2027-02-01T10:00:00.000Z', maxPoints: 100, latePolicy: 'ACCEPT', latePenalty: 0, rubric: [], fileIds: [], published: true };

it('sinif kodu boşluq, tire və kiçik hərflə də oxunur', () => {
  expect(joinSchema.parse({ code: ' ab3k-9xyz ' }).code).toBe('AB3K9XYZ');
  expect(joinSchema.safeParse({ code: 'AB3' }).success).toBe(false);
});

it('meyar cədvəli varsa, ümumi bal onların cəmidir', () => {
  const row = (points: number) => ({ title: 'Meyar', description: '', points });
  expect(assignmentInputSchema.parse({ ...work, rubric: [row(6), row(2.5)] }).maxPoints).toBe(8.5);
  expect(assignmentInputSchema.parse(work).maxPoints).toBe(100);
});

it('cərimə qaydası faizsiz qəbul olunmur, bal 0,25 addımladır', () => {
  expect(assignmentInputSchema.safeParse({ ...work, latePolicy: 'PENALTY' }).success).toBe(false);
  const score = (points: number) => scoresInputSchema.safeParse({ scores: [{ studentId: '0199d1d2-0000-7000-8000-000000000001', points, excused: false }] }).success;
  expect([score(7.25), score(7.1), score(-1), score(Number.NaN)]).toEqual([true, false, false, false]);
});

it('qrupun günləri və cədvəli yoxlanır', () => {
  const group = { name: 'B1', startsOn: '2027-02-01', endsOn: '2027-05-01', teacherIds: [], schedule: [], policy: DEFAULT_POLICY };
  expect(groupInputSchema.safeParse(group).success).toBe(true);
  expect(groupInputSchema.safeParse({ ...group, endsOn: '2027-01-01' }).success).toBe(false);
  expect(groupInputSchema.safeParse({ ...group, startsOn: '2027-02-31' }).success).toBe(false);
});
