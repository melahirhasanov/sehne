import type { Achievement, AchievementKey, AttendanceStatus, GradeCategory } from '@sehne/shared';

/** Nailiyyətlər yalnız şagirdin öz işindən hesablanır, başqaları ilə müqayisə yoxdur. Bazaya toxunmur. */
export type AchievementFacts = {
  works: { category: GradeCategory; quiz: boolean; dueAt: Date; submittedAt: Date | null; percent: number | null; at: Date }[];
  attendance: { status: AttendanceStatus; at: Date }[];
  practice: Date[];
  certificates: Date[];
};
const early = (dates: Date[]) => dates.toSorted((a, b) => a.getTime() - b.getTime());

export function achievementsOf(facts: AchievementFacts): Achievement[] {
  /** goal sayda hadisə olanda alınır, tarix goal-cı hadisənindir. */
  const reach = (key: AchievementKey, dates: Date[], goal: number): Achievement => ({ key, earnedAt: early(dates)[goal - 1]?.toISOString() ?? null, now: Math.min(dates.length, goal), goal });
  const submitted = facts.works.filter((work) => work.submittedAt);
  const graded = facts.works.filter((work) => work.percent !== null).sort((a, b) => a.at.getTime() - b.at.getTime());

  // Üzrlü qayıb sıranı qırmır, amma sayılmır da.
  let run = 0;
  let best = 0;
  let streakAt: Date | null = null;
  const lessons = facts.attendance.filter((item) => item.status !== 'EXCUSED').sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const lesson of lessons) {
    run = lesson.status === 'ABSENT' ? 0 : run + 1;
    best = Math.max(best, run);
    if (run === 5) streakAt ??= lesson.at;
  }

  /** Eyni növ işdə əvvəlki nəticədən ən azı 20 faiz yaxşı. */
  const better = graded.flatMap((work, index) => {
    const before = graded.slice(0, index).findLast((item) => item.category === work.category);
    return before && work.percent! - before.percent! >= 20 ? [work.at] : [];
  });
  return [
    reach('first_work', submitted.map((work) => work.submittedAt!), 1),
    reach('on_time_5', submitted.filter((work) => work.submittedAt! <= work.dueAt).map((work) => work.submittedAt!), 5),
    { key: 'attend_5', earnedAt: streakAt?.toISOString() ?? null, now: Math.min(best, 5), goal: 5 },
    reach('attend_20', lessons.filter((lesson) => lesson.status !== 'ABSENT').map((lesson) => lesson.at), 20),
    reach('high_score', graded.filter((work) => work.percent! >= 90).map((work) => work.at), 1),
    reach('perfect_quiz', graded.filter((work) => work.quiz && work.percent! >= 100).map((work) => work.at), 1),
    reach('comeback', better, 1),
    reach('practice_20', facts.practice, 20),
    reach('certificate', facts.certificates, 1),
  ];
}

/** Mövzu üzrə orta faiz. */
export function topicPercents(answers: readonly { topic: string; share: number }[]): { topic: string; percent: number; answers: number }[] {
  const byTopic = new Map<string, number[]>();
  for (const { topic, share } of answers) if (topic) byTopic.set(topic, [...(byTopic.get(topic) ?? []), share]);
  return [...byTopic].map(([topic, shares]) => ({ topic, answers: shares.length, percent: Math.round((shares.reduce((sum, share) => sum + share, 0) / shares.length) * 100) }));
}
