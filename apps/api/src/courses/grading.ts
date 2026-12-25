import type { AttendanceStatus, AttentionReason, GradeCategory, GradePolicy, LatePolicy, WorkState } from '@sehne/shared';
import { GRADE_CATEGORIES } from '@sehne/shared';

/**
 * Qiymət hesabı (PROMPT.md, D7). Bazaya toxunmur, bütün rəqəmlər 0-100 faizdir və yuvarlaqlaşdırılmır.
 * Saytda heç bir başqa yerdə ortalama hesablanmır.
 */
const DAY = 86_400_000;

/** waiting: canlı quiz hələ bitməyib, planlanan vaxt keçsə də heç kim 0 almır. */
export type WorkRule = { online: boolean; dueAt: Date; waiting?: boolean };
export type SubmissionFacts = { submittedAt: Date | null; returnedAt: Date | null; percent: number | null; excused: boolean; /** Yalnız bu şagirdin son tarixi */ dueAt?: Date | null };

export function workState(work: WorkRule, submission: SubmissionFacts | null | undefined, joinedAt: Date, now: Date): WorkState {
  if (submission?.excused) return 'excused';
  if (submission && submission.percent !== null) return 'graded';
  if (submission?.returnedAt) return 'returned';
  if (submission?.submittedAt) return 'pending';
  if (work.waiting || (submission?.dueAt ?? work.dueAt) > now) return 'open';
  // Qrupa sonradan qoşulan şagird köhnə işlərə görə 0 almır.
  if ((submission?.dueAt ?? work.dueAt) < joinedAt) return 'skipped';
  return work.online ? 'missing' : 'pending';
}

/** Hesaba düşən faiz. null: bu iş hesabda iştirak etmir. */
export const countedPercent = (state: WorkState, percent: number | null): number | null => (state === 'graded' ? percent : state === 'missing' ? 0 : null);

export type LateRule = { dueAt: Date; latePolicy: LatePolicy; latePenalty: number };
export const isLate = (dueAt: Date, countedAt: Date | null) => countedAt !== null && countedAt > dueAt;
/** Hər başlanan gün üçün çıxılan faiz, cəmi ən çox 100. */
export function latePenalty(rule: LateRule, countedAt: Date | null): number {
  if (rule.latePolicy !== 'PENALTY' || !isLate(rule.dueAt, countedAt)) return 0;
  return Math.min(100, Math.ceil((countedAt!.getTime() - rule.dueAt.getTime()) / DAY) * rule.latePenalty);
}
/** Cərimə qazanılan baldan çıxılır: 80% yazılan iş 10% cərimə ilə 72% olur. */
export const workPercent = (points: number, rule: LateRule & { maxPoints: number }, countedAt: Date | null): number =>
  Math.min(100, ((points / rule.maxPoints) * 100 * (100 - latePenalty(rule, countedAt))) / 100);

export const attendancePercent = (status: AttendanceStatus, scores: GradePolicy['attendance']): number | null => (status === 'EXCUSED' ? null : scores[status]);

export const mean = (values: readonly number[]): number | null => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

export type Result = { category: GradeCategory; percent: number; at: Date };
export type Scores = Record<GradeCategory, number | null>;

/** Kateqoriya balı: həmin kateqoriyadakı nəticələrin ortası. */
export const categoryScores = (results: readonly Result[]): Scores =>
  Object.fromEntries(GRADE_CATEGORIES.map((category) => [category, mean(results.filter((item) => item.category === category).map((item) => item.percent))])) as Scores;

/** Σ(bal × çəki) / Σ(nəticəsi olan kateqoriyaların çəkisi) */
export function studentAverage(scores: Scores, weights: GradePolicy['weights']): number | null {
  const counted = GRADE_CATEGORIES.filter((category) => scores[category] !== null && weights[category] > 0);
  const total = counted.reduce((sum, category) => sum + weights[category], 0);
  return total ? counted.reduce((sum, category) => sum + scores[category]! * weights[category], 0) / total : null;
}
export const averageOf = (results: readonly Result[], weights: GradePolicy['weights']) => studentAverage(categoryScores(results), weights);

/** Qrup və kurs üçün eynidir: qiyməti olan şagirdlərin ortalamalarının ortası. */
export const averageOfStudents = (averages: readonly (number | null)[]): number | null => mean(averages.filter((value) => value !== null));

const bakuDay = (date: Date) => new Date(date.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
/** Hər nəticə günündən sonra ortalama neçə olub. */
export function progressOf(results: readonly Result[], weights: GradePolicy['weights']): { day: string; average: number }[] {
  const sorted = results.toSorted((a, b) => a.at.getTime() - b.at.getTime());
  return [...new Set(sorted.map((item) => bakuDay(item.at)))].flatMap((day) => {
    const average = averageOf(sorted.filter((item) => bakuDay(item.at) <= day), weights);
    return average === null ? [] : [{ day, average }];
  });
}

const DROP = 15;
/** Müəllimin diqqətinə: ardıcıl 2 qayıb, 3 verilməmiş iş və ya 30 gündə 15 faizdən çox düşmə. */
export function attentionOf(input: { attendance: readonly AttendanceStatus[]; missing: number; results: readonly Result[]; weights: GradePolicy['weights'] }, now: Date): AttentionReason[] {
  const reasons: AttentionReason[] = [];
  const present = input.attendance.findLastIndex((status) => status !== 'ABSENT');
  const absent = input.attendance.length - 1 - present;
  if (absent >= 2) reasons.push({ kind: 'absent', count: absent });
  if (input.missing >= 3) reasons.push({ kind: 'missing', count: input.missing });
  const old = input.results.filter((item) => item.at.getTime() < now.getTime() - 30 * DAY);
  const [before, after] = [averageOf(old, input.weights), averageOf(input.results, input.weights)];
  if (old.length >= 3 && before !== null && after !== null && before - after >= DROP) reasons.push({ kind: 'drop', count: Math.round(before - after) });
  return reasons;
}
