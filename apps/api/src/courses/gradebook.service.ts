import { Inject, Injectable } from '@nestjs/common';
import { type AttendanceStatus, GRADE_CATEGORIES, GROUP_AVERAGE_MIN, type GradePolicy, type GradeReport, type Journal, type PersonRef, type QuizMode, type ReportResult, type WorkCell, type WorkRow } from '@sehne/shared';
import { notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { attendancePercent, attentionOf, averageOf, averageOfStudents, categoryScores, countedPercent, isLate, progressOf, type Result, workState } from './grading.js';

export const PERSON = { select: { id: true, name: true } } as const;
export const byName = (a: PersonRef, b: PersonRef) => a.name.localeCompare(b.name, 'az') || (a.id < b.id ? -1 : 1);
export const round = (value: number) => Math.round(value * 100) / 100;
export const rounded = (value: number | null) => (value === null ? null : round(value));

const SUBMISSION = { select: { studentId: true, submittedAt: true, countedAt: true, returnedAt: true, points: true, percent: true, excused: true, gradedAt: true, dueAt: true } } as const;
export type Facts = Prisma.SubmissionGetPayload<typeof SUBMISSION>;
export const QUIZ_FACTS = { select: { mode: true, endedAt: true } } as const;
type Work = { id: string; title: string; category: WorkRow['category']; online: boolean; dueAt: Date; maxPoints: number; quiz: { mode: QuizMode; endedAt: Date | null } | null };
export const workRow = (work: Work): WorkRow => ({ id: work.id, title: work.title, category: work.category, online: work.online, dueAt: work.dueAt.toISOString(), maxPoints: work.maxPoints, quiz: work.quiz?.mode ?? null });
export const cellOf = (work: Work, submission: Facts | undefined | null, joinedAt: Date, now: Date): WorkCell => ({
  state: workState({ ...work, waiting: work.quiz?.mode === 'LIVE' && !work.quiz.endedAt }, submission, joinedAt, now),
  percent: rounded(submission?.percent ?? null),
  points: submission?.points ?? null,
  late: isLate(work.dueAt, submission?.countedAt ?? null),
});

/** Bir qrupun bütün nəticələri. Jurnal, hesabat, kabinet və ixrac eyni hesabdan istifadə edir. */
@Injectable()
export class GradebookService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async load(groupId: string, now = new Date()) {
    const group = await this.prisma.courseGroup.findUnique({
      where: { id: groupId },
      include: {
        course: true,
        enrollments: { where: { leftAt: null }, include: { student: PERSON } },
        assignments: { where: { publishedAt: { not: null } }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], include: { submissions: SUBMISSION, quiz: QUIZ_FACTS } },
        lessons: { where: { cancelled: false, startsAt: { lte: now } }, orderBy: { startsAt: 'asc' }, include: { attendance: true } },
      },
    });
    if (!group) throw notFound();
    const policy = read<GradePolicy>(group.policy);
    const students = group.enrollments.toSorted((a, b) => byName(a.student, b.student)).map(({ student, joinedAt }) => {
      const works = group.assignments.map((work) => {
        const submission = work.submissions.find((item) => item.studentId === student.id);
        return { work, submission, cell: cellOf(work, submission, joinedAt, now) };
      });
      const attendance = group.lessons.flatMap((lesson) => {
        const mark = lesson.attendance.find((item) => item.studentId === student.id);
        return mark ? [{ lesson, status: mark.status as AttendanceStatus }] : [];
      });
      const results: Result[] = [
        ...works.flatMap(({ work, submission, cell }) => {
          const percent = countedPercent(cell.state, submission?.percent ?? null);
          // Vaxtından əvvəl yoxlanan iş yoxlandığı gündən sayılır.
          const at = submission?.gradedAt && submission.gradedAt < work.dueAt ? submission.gradedAt : work.dueAt;
          return percent === null ? [] : [{ category: work.category, percent, at }];
        }),
        ...attendance.flatMap(({ lesson, status }) => {
          const percent = attendancePercent(status, policy.attendance);
          return percent === null ? [] : [{ category: 'ATTENDANCE' as const, percent, at: lesson.startsAt }];
        }),
      ];
      return { student, works, attendance, results, average: averageOf(results, policy.weights) };
    });
    return { group, policy, students, average: averageOfStudents(students.map((item) => item.average)), now };
  }

  async journal(groupId: string): Promise<Journal> {
    const { group, policy, students, average } = await this.load(groupId);
    return {
      group: { id: group.id, name: group.name, course: group.course.name, scale: policy.scale, weights: policy.weights },
      works: group.assignments.map(workRow),
      lessons: group.lessons.map((lesson) => ({ id: lesson.id, startsAt: lesson.startsAt.toISOString(), topic: lesson.topic })),
      average: rounded(average),
      rows: students.map((item) => {
        const scores = categoryScores(item.results);
        return {
          student: item.student,
          average: rounded(item.average),
          categories: Object.fromEntries(GRADE_CATEGORIES.map((key) => [key, rounded(scores[key])])) as Journal['rows'][number]['categories'],
          works: Object.fromEntries(item.works.map(({ work, cell }) => [work.id, cell])),
          attendance: Object.fromEntries(item.attendance.map(({ lesson, status }) => [lesson.id, status])),
        };
      }),
    };
  }

  /** Balın necə alındığı. Başqa şagirdlərin adı və qiyməti bura düşmür. */
  async report(groupId: string, studentId: string): Promise<GradeReport> {
    const { group, policy, students, average } = await this.load(groupId);
    const own = students.find((item) => item.student.id === studentId);
    if (!own) throw notFound();
    const scores = categoryScores(own.results);
    const graded = students.filter((item) => item.average !== null).length;
    return {
      group: { id: group.id, name: group.name, course: group.course.name, scale: policy.scale },
      student: own.student,
      average: rounded(own.average),
      groupAverage: graded >= GROUP_AVERAGE_MIN ? rounded(average) : null,
      categories: GRADE_CATEGORIES.map((category) => ({
        category,
        weight: policy.weights[category],
        score: rounded(scores[category]),
        results: (category === 'ATTENDANCE'
          ? own.attendance.map(({ lesson, status }): ReportResult => ({ id: lesson.id, title: lesson.topic, at: lesson.startsAt.toISOString(), state: status, percent: attendancePercent(status, policy.attendance), points: null, maxPoints: null }))
          : own.works.filter(({ work }) => work.category === category).map(({ work, cell }): ReportResult => ({ id: work.id, title: work.title, at: work.dueAt.toISOString(), state: cell.state, percent: countedPercent(cell.state, cell.percent), points: cell.points, maxPoints: work.maxPoints }))
        ).reverse(),
      })),
      progress: progressOf(own.results, policy.weights).map((item) => ({ ...item, average: round(item.average) })),
    };
  }

  attention({ students, policy, now }: Awaited<ReturnType<GradebookService['load']>>) {
    return students.flatMap((item) => {
      const reasons = attentionOf({ attendance: item.attendance.map(({ status }) => status), missing: item.works.filter(({ cell }) => cell.state === 'missing').length, results: item.results, weights: policy.weights }, now);
      return reasons.length ? [{ student: item.student, reasons }] : [];
    });
  }
}
