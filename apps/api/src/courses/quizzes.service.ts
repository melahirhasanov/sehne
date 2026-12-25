import { Inject, Injectable } from '@nestjs/common';
import { type attemptGradesSchema, type AttemptRow, paperPoints, type PersonRef, type ProctorKind, type QuizAnalysis, type QuizInput, type QuizPaper, type QuizStudentInput, type ReviewAnswer, type TeacherAttempt, type TeacherQuiz } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BankService } from './bank.service.js';
import { fileRef } from './course-files.service.js';
import { byName, cellOf, PERSON } from './gradebook.service.js';
import { MembershipService } from './membership.service.js';
import { analyse, attemptPoints, type LayoutRow, publicQuestion, type Row } from './questions.js';
import { closesAt, deadlineOf, gradedOf, layoutOf, liveState, QuizCore, type QuizData, rowOf, type Tx } from './quiz-core.service.js';

type AnswerRow = { questionId: string; value: unknown; points: number | null; feedback: string; file: Parameters<typeof fileRef>[0] | null };
/** Cavabların siyahısı: müəllimə həmişə, şagirdə yalnız cavablar açılanda həlli ilə birlikdə. */
export const reviewAnswers = (rows: readonly Row[], layout: readonly LayoutRow[], answers: readonly AnswerRow[]): ReviewAnswer[] =>
  layout.flatMap(({ id, order }) => {
    const row = rows.find((item) => item.id === id);
    if (!row) return [];
    const answer = answers.find((item) => item.questionId === id);
    return [{ question: publicQuestion(row, order), value: (answer?.value ?? null) as ReviewAnswer['value'], file: answer?.file ? fileRef(answer.file) : null, points: answer ? answer.points : 0, feedback: answer?.feedback ?? '', solution: { answer: row.question.answer, explanation: row.question.explanation } }];
  });

/** Quiz və imtahan: müəllim tərəfi. */
@Injectable()
export class QuizzesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(BankService) private readonly bank: BankService,
    @Inject(QuizCore) private readonly core: QuizCore,
  ) {}

  private split({ title, text, dueAt, published, paper, opensAt, ...settings }: QuizInput) {
    return {
      published,
      paper,
      settings: { ...settings, opensAt: opensAt ? new Date(opensAt) : null },
      work: { title, text, dueAt: new Date(dueAt), category: settings.mode === 'EXAM' ? ('EXAM' as const) : ('QUIZ' as const), online: true, latePolicy: 'CLOSED' as const, latePenalty: 0, rubric: [] },
    };
  }

  async create(actor: Actor, groupId: string, input: QuizInput) {
    await this.members.teacher(actor, groupId, true);
    const { work, settings, paper, published } = this.split(input);
    if (!paper) throw fail(400, 'VALIDATION_FAILED', 'Ən azı bir sual əlavə et', { 'paper.questions': 'Ən azı bir sual əlavə et' });
    if (published) this.future(input);
    return this.prisma.$transaction(async (tx) => {
      const { id } = await tx.assignment.create({ data: { ...work, groupId, maxPoints: paperPoints(paper), publishedAt: published ? new Date() : null } });
      await tx.quiz.create({ data: { id, ...settings, pools: [] } });
      await this.writePaper(tx, actor, id, paper);
      return { id };
    });
  }

  async update(actor: Actor, id: string, input: QuizInput) {
    await this.own(actor, id, true);
    const { work, settings, paper, published } = this.split(input);
    await this.prisma.$transaction(async (tx) => {
      const old = await this.core.lockQuiz(tx, id, 'write');
      const used = (await tx.attempt.count({ where: { quizId: id } })) > 0;
      if (used || old.liveAt) {
        if (paper) throw fail(409, 'HAS_WORK', 'Şagirdlər başlayıb, ona görə suallar daha dəyişmir');
        if (settings.mode !== old.mode) throw fail(409, 'HAS_WORK', 'Şagirdlər başlayıb, ona görə rejim daha dəyişmir');
        if (!published) throw fail(409, 'HAS_WORK', 'Şagirdlər başlayıb, quizi gizlətmək olmaz');
      }
      if (settings.mode === 'LIVE' && !paper && read<unknown[]>(old.pools).length) throw fail(409, 'STALE', 'Canlı quizdə hovuz olmur. Sualları yenidən seç');
      const dueAt = old.endedAt ? old.assignment.dueAt : work.dueAt;
      if (published && (!old.assignment.publishedAt || dueAt.getTime() !== old.assignment.dueAt.getTime())) this.future(input);
      await tx.assignment.update({ where: { id }, data: { ...work, dueAt, ...(paper && { maxPoints: paperPoints(paper) }), publishedAt: published ? (old.assignment.publishedAt ?? new Date()) : null } });
      await tx.quiz.update({ where: { id }, data: settings });
      if (paper) {
        await tx.quizQuestion.deleteMany({ where: { quizId: id } });
        await this.writePaper(tx, actor, id, paper);
      }
      // Vaxt dəyişəndə davam edən cəhdlərin son anı da yenidən hesablanır.
      const students = await tx.quizStudent.findMany({ where: { quizId: id } });
      for (const extra of students) await this.applyExtra(tx, id, extra.studentId, dueAt, extra);
      if (settings.mode === 'LIVE') return;
      for (const attempt of await tx.attempt.findMany({ where: { quizId: id, submittedAt: null } })) await tx.attempt.update({ where: { id: attempt.id }, data: { deadlineAt: deadlineOf(settings, dueAt, students.find((item) => item.studentId === attempt.studentId), attempt.startedAt) } });
    });
  }

  /** Vaxtı keçmiş quiz dərc olunsa, bütün qrup o anda 0 alardı. */
  private future(input: QuizInput) {
    if (input.mode !== 'LIVE' && Date.parse(input.dueAt) <= Date.now()) throw fail(400, 'VALIDATION_FAILED', 'Bitmə vaxtı keçib', { dueAt: 'Vaxt gələcəkdə olmalıdır' });
  }

  private async writePaper(tx: Tx, actor: Actor, quizId: string, paper: QuizPaper) {
    const rows = [...paper.questions.map((item) => ({ ...item, pool: null as number | null })), ...paper.pools.flatMap((pool, index) => pool.questions.map((question) => ({ question, points: pool.points, pool: index as number | null })))];
    await this.bank.assertFiles(tx, actor, rows.map((row) => row.question));
    await tx.quizQuestion.createMany({ data: rows.map(({ question, points, pool }, position) => ({ quizId, position, pool, points, content: question, fileId: question.fileId })) });
    await tx.quiz.update({ where: { id: quizId }, data: { pools: paper.pools.map(({ name, take, points }) => ({ name, take, points })) } });
  }

  async detail(actor: Actor, id: string): Promise<TeacherQuiz> {
    const quiz = await this.own(actor, id);
    const { assignment } = quiz;
    const [students, submissions, attempts, extras, finished] = await Promise.all([
      this.prisma.enrollment.findMany({ where: { groupId: assignment.groupId, leftAt: null }, include: { student: PERSON } }),
      this.prisma.submission.findMany({ where: { assignmentId: id } }),
      this.prisma.attempt.findMany({ where: { quizId: id }, orderBy: { number: 'asc' }, include: { _count: { select: { events: true } } } }),
      this.prisma.quizStudent.findMany({ where: { quizId: id } }),
      this.core.finished(quiz),
    ]);
    const now = new Date();
    return {
      ...this.core.info(quiz),
      published: assignment.publishedAt !== null, archived: assignment.group.archivedAt !== null, review: quiz.review, finished, locked: attempts.length > 0 || quiz.liveAt !== null, live: liveState(quiz),
      settings: { mode: quiz.mode, opensAt: quiz.opensAt?.toISOString() ?? null, dueAt: assignment.dueAt.toISOString(), minutes: quiz.minutes, attempts: quiz.attempts, shuffleQuestions: quiz.shuffleQuestions, shuffleOptions: quiz.shuffleOptions, proctor: quiz.proctor, teams: quiz.teams, goal: quiz.goal, seconds: quiz.seconds },
      questions: quiz.questions.map((item) => ({ ...rowOf(item), pool: item.pool })),
      pools: read<TeacherQuiz['pools']>(quiz.pools),
      rows: students.toSorted((a, b) => byName(a.student, b.student)).map(({ student, joinedAt }) => {
        const submission = submissions.find((item) => item.studentId === student.id);
        const extra = extras.find((item) => item.studentId === student.id);
        const { state, percent, points } = cellOf({ ...assignment, quiz }, submission, joinedAt, now);
        return {
          ...student, state, percent, points,
          extra: { extraMinutes: extra?.extraMinutes ?? 0, extraAttempts: extra?.extraAttempts ?? 0, until: extra?.until?.toISOString() ?? null, excused: submission?.excused ?? false },
          attempts: attempts.filter((attempt) => attempt.studentId === student.id).map((attempt): AttemptRow => ({ id: attempt.id, number: attempt.number, startedAt: attempt.startedAt.toISOString(), submittedAt: attempt.submittedAt?.toISOString() ?? null, auto: attempt.auto, points: attempt.points, signals: attempt._count.events })),
        };
      }),
    };
  }

  /** Əlavə vaxt, təkrar cəhd, ayrıca son tarix və üzrlü. */
  async setStudent(actor: Actor, id: string, studentId: string, { excused, until, ...input }: QuizStudentInput) {
    const quiz = await this.own(actor, id, true);
    if (!quiz.assignment.publishedAt) throw fail(409, 'DRAFT', 'Əvvəl quizi qrupa göndər');
    await this.prisma.$transaction(async (tx) => {
      const { assignment, ...locked } = await this.core.lockQuiz(tx, id, 'write');
      if (!(await tx.enrollment.count({ where: { groupId: assignment.groupId, studentId, leftAt: null } }))) throw notFound();
      const before = await tx.quizStudent.findUnique({ where: { quizId_studentId: { quizId: id, studentId } } });
      const extra = { ...input, until: until ? new Date(until) : null };
      if (extra.until && extra.until.getTime() !== before?.until?.getTime() && extra.until <= new Date()) throw fail(400, 'VALIDATION_FAILED', 'Vaxt keçib', { until: 'Vaxt gələcəkdə olmalıdır' });
      await tx.quizStudent.upsert({ where: { quizId_studentId: { quizId: id, studentId } }, create: { quizId: id, studentId, ...extra }, update: extra });
      const old = await this.applyExtra(tx, id, studentId, assignment.dueAt, extra);
      if (locked.mode !== 'LIVE') for (const attempt of await tx.attempt.findMany({ where: { quizId: id, studentId, submittedAt: null } })) await tx.attempt.update({ where: { id: attempt.id }, data: { deadlineAt: deadlineOf(locked, assignment.dueAt, extra, attempt.startedAt) } });
      if (excused !== old.excused) {
        await tx.submission.update({ where: { id: old.id }, data: { excused, ...(excused && { points: null, percent: null, gradedAt: null }) } });
        await this.core.sync(tx, id, studentId);
      }
      const show = (value: { extraMinutes: number; extraAttempts: number; until: Date | null } | null, free: boolean) => ({ work: assignment.title, minutes: `+${value?.extraMinutes ?? 0} dəq`, attempts: `+${value?.extraAttempts ?? 0} cəhd`, until: value?.until?.toISOString() ?? null, ...(free && { excused: 'EXCUSED' }) });
      await this.audit.write({ action: 'quiz.student_changed', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: studentId }, before: show(before, old.excused), after: show(extra, excused) }, tx);
    });
  }

  /** Şagirdin öz son tarixi jurnala da düşür, yoxsa əlavə vaxt bitməmiş iş 0 görünərdi. */
  private async applyExtra(tx: Tx, quizId: string, studentId: string, dueAt: Date, extra: { extraMinutes: number; until: Date | null }) {
    const submission = await this.core.lockSubmission(tx, quizId, studentId);
    await tx.submission.update({ where: { id: submission.id }, data: { dueAt: extra.until || extra.extraMinutes ? closesAt(dueAt, extra) : null } });
    return submission;
  }

  async setReview(actor: Actor, id: string, review: boolean) {
    await this.own(actor, id, true);
    await this.prisma.quiz.update({ where: { id }, data: { review } });
  }

  async analysis(actor: Actor, id: string): Promise<QuizAnalysis> {
    const quiz = await this.own(actor, id);
    const attempts = await this.prisma.attempt.findMany({ where: { quizId: id, submittedAt: { not: null } }, include: { answers: true } });
    return analyse(quiz.questions.map(rowOf), attempts.map((attempt) => ({ layout: layoutOf(attempt), answers: gradedOf(attempt.answers) })));
  }

  async attempt(actor: Actor, id: string): Promise<TeacherAttempt> {
    const attempt = await this.prisma.attempt.findUnique({ where: { id }, include: { student: PERSON, answers: { include: { file: true } }, events: { orderBy: { id: 'asc' } } } });
    if (!attempt) throw notFound();
    const quiz = await this.own(actor, attempt.quizId);
    const waiting = await this.prisma.attempt.findFirst({ where: { quizId: quiz.id, submittedAt: { not: null }, points: null, id: { not: id }, student: { enrollments: { some: { groupId: quiz.assignment.groupId, leftAt: null } } } }, orderBy: { submittedAt: 'asc' } });
    return {
      id, quiz: this.core.info(quiz), archived: quiz.assignment.group.archivedAt !== null, student: attempt.student as PersonRef, number: attempt.number, startedAt: attempt.startedAt.toISOString(), submittedAt: attempt.submittedAt?.toISOString() ?? null, auto: attempt.auto, points: attempt.points,
      answers: reviewAnswers(quiz.questions.map(rowOf), layoutOf(attempt), attempt.answers), events: attempt.events.map((event) => ({ kind: event.kind as ProctorKind, at: event.at.toISOString() })), next: waiting?.id ?? null,
    };
  }

  /** Açıq cavabın balı və ya avtomatik balın düzəlişi. */
  async grade(actor: Actor, id: string, { grades }: z.output<typeof attemptGradesSchema>) {
    const found = await this.prisma.attempt.findUnique({ where: { id } });
    if (!found) throw notFound();
    const quiz = await this.own(actor, found.quizId, true);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Attempt" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const attempt = await tx.attempt.findUniqueOrThrow({ where: { id } });
      if (!attempt.submittedAt) throw fail(409, 'NOT_SUBMITTED', 'Şagird hələ bitirməyib');
      const layout = layoutOf(attempt);
      for (const { questionId, points, feedback } of grades) {
        const row = quiz.questions.find((item) => item.id === questionId);
        if (!row || !layout.some((item) => item.id === questionId)) throw notFound();
        if (points > row.points) throw fail(400, 'BAD_POINTS', `Bu sual üçün ən çox ${String(row.points).replace('.', ',')} bal olar`, { [`points.${questionId}`]: `Ən çox ${String(row.points).replace('.', ',')} bal` });
        await tx.answer.upsert({ where: { attemptId_questionId: { attemptId: id, questionId } }, create: { attemptId: id, questionId, points, feedback }, update: { points, feedback } });
      }
      await tx.attempt.update({ where: { id }, data: { points: attemptPoints(layout, gradedOf(await tx.answer.findMany({ where: { attemptId: id } }))) } });
      await this.core.sync(tx, attempt.quizId, attempt.studentId, actor);
    });
  }

  async own(actor: Actor, id: string, write = false): Promise<QuizData> {
    const quiz = await this.core.load(id);
    await this.members.teacher(actor, quiz.assignment.groupId, write);
    return quiz;
  }
}
