import { Inject, Injectable } from '@nestjs/common';
import { type AnswerValue, ANSWER_GRACE_MS, type GradePolicy, type LiveState, type QuestionInput, type QuizInfo } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { fileRef } from './course-files.service.js';
import { attemptPoints, type Graded, type LayoutRow, pointsFor, type Row } from './questions.js';

export type Tx = Prisma.TransactionClient;
export const QUIZ = { questions: { orderBy: { position: 'asc' }, include: { file: true } }, assignment: { include: { group: true } } } satisfies Prisma.QuizInclude;
export type QuizData = Prisma.QuizGetPayload<{ include: typeof QUIZ }>;
type Extra = { extraMinutes: number; until: Date | null } | null | undefined;

export const rowOf = (item: QuizData['questions'][number]): Row => ({ id: item.id, points: item.points, question: read<QuestionInput>(item.content), file: item.file && fileRef(item.file) });
export const layoutOf = (attempt: { layout: Prisma.JsonValue }) => read<LayoutRow[]>(attempt.layout);
export const gradedOf = (answers: readonly { questionId: string; value: Prisma.JsonValue; points: number | null }[]): Graded[] => answers.map((item) => ({ questionId: item.questionId, value: read<AnswerValue>(item.value), points: item.points }));

/** Şagirdin son anı: öz tarixi və ya ümumi tarix, üstəgəl əlavə dəqiqələr. */
export const closesAt = (dueAt: Date, extra: Extra): Date => new Date((extra?.until ?? dueAt).getTime() + (extra?.extraMinutes ?? 0) * 60_000);
/** Vaxtı yalnız server hesablayır: ya cəhdin müddəti bitir, ya da son tarix gəlir. */
export function deadlineOf(quiz: { minutes: number | null }, dueAt: Date, extra: Extra, startedAt: Date): Date {
  const end = closesAt(dueAt, extra).getTime();
  return new Date(quiz.minutes === null ? end : Math.min(end, startedAt.getTime() + (quiz.minutes + (extra?.extraMinutes ?? 0)) * 60_000));
}
export function liveState(quiz: { liveAt: Date | null; liveIndex: number | null; liveOpen: boolean; liveEndsAt: Date | null; endedAt: Date | null }, now = Date.now()): LiveState {
  if (quiz.endedAt) return 'ENDED';
  if (!quiz.liveAt) return 'IDLE';
  if (quiz.liveIndex === null) return 'LOBBY';
  return quiz.liveOpen && (!quiz.liveEndsAt || quiz.liveEndsAt.getTime() > now) ? 'QUESTION' : 'CLOSED';
}

/** Müəllim və şagird tərəfinin ortaq hissəsi: cəhdin bağlanması və qiymətin jurnala düşməsi. */
@Injectable()
export class QuizCore {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async load(id: string, tx: Tx = this.prisma): Promise<QuizData> {
    const quiz = await tx.quiz.findUnique({ where: { id }, include: QUIZ });
    if (!quiz) throw notFound();
    return quiz;
  }

  info(quiz: QuizData): QuizInfo {
    const { assignment } = quiz;
    const pools = read<{ take: number }[]>(quiz.pools);
    return {
      id: quiz.id, title: assignment.title, text: assignment.text, group: { id: assignment.group.id, name: assignment.group.name }, mode: quiz.mode, opensAt: quiz.opensAt?.toISOString() ?? null, dueAt: assignment.dueAt.toISOString(), minutes: quiz.minutes, attempts: quiz.attempts,
      maxPoints: assignment.maxPoints, scale: read<GradePolicy>(assignment.group.policy).scale, proctor: quiz.proctor, count: quiz.questions.filter((item) => item.pool === null).length + pools.reduce((sum, pool) => sum + pool.take, 0),
    };
  }

  /** Hamı bitirib: düzgün cavablar yalnız bundan sonra göstərilə bilər. */
  async finished(quiz: QuizData): Promise<boolean> {
    if (quiz.mode === 'LIVE') return quiz.endedAt !== null;
    const now = new Date();
    if (quiz.assignment.dueAt > now) return false;
    const [later, running] = await Promise.all([this.prisma.submission.count({ where: { assignmentId: quiz.id, dueAt: { gt: now } } }), this.prisma.attempt.count({ where: { quizId: quiz.id, submittedAt: null } })]);
    return !later && !running;
  }

  /** Cəhdi bağlayır və avtomatik balları yazır. İkinci dəfə çağırılsa, heç nə dəyişmir. */
  async finish(tx: Tx, attemptId: string, { at, auto }: { at: Date; auto: boolean }): Promise<boolean> {
    await tx.$queryRaw`SELECT "id" FROM "Attempt" WHERE "id" = ${attemptId}::uuid FOR UPDATE`;
    const attempt = await tx.attempt.findUnique({ where: { id: attemptId }, include: { answers: true } });
    if (!attempt || attempt.submittedAt) return false;
    const questions = await tx.quizQuestion.findMany({ where: { quizId: attempt.quizId } });
    const graded = gradedOf(attempt.answers).map((answer) => {
      const row = questions.find((item) => item.id === answer.questionId)!;
      return { ...answer, points: pointsFor({ points: row.points, question: read<QuestionInput>(row.content) }, answer.value) };
    });
    for (const { questionId, points } of graded) await tx.answer.update({ where: { attemptId_questionId: { attemptId, questionId } }, data: { points } });
    await tx.attempt.update({ where: { id: attemptId }, data: { submittedAt: at, auto, points: attemptPoints(layoutOf(attempt), graded) } });
    await this.sync(tx, attempt.quizId, attempt.studentId);
    return true;
  }

  /** Vaxtı bitən cəhdi server özü təhvil verir. Təhvil vaxtı kimi son an yazılır. */
  async expire(attempt: { id: string; submittedAt: Date | null; deadlineAt: Date | null }): Promise<boolean> {
    if (attempt.submittedAt || !attempt.deadlineAt || attempt.deadlineAt.getTime() + ANSWER_GRACE_MS > Date.now()) return false;
    return this.prisma.$transaction((tx) => this.finish(tx, attempt.id, { at: attempt.deadlineAt!, auto: true }));
  }

  /** Bağlı səhifə və kəsilmiş internet: heç kim açmasa belə, fon işi təhvil verir. */
  async sweep() {
    const late = await this.prisma.attempt.findMany({ where: { submittedAt: null, deadlineAt: { lt: new Date(Date.now() - ANSWER_GRACE_MS) } }, take: 200 });
    for (const attempt of late) await this.expire(attempt);
  }

  /** Ən yaxşı cəhd jurnala düşür. Yoxlanmamış cəhd varsa, iş "yoxlanmayıb" qalır. */
  async sync(tx: Tx, quizId: string, studentId: string, actor?: Actor) {
    const old = await this.lockSubmission(tx, quizId, studentId);
    const attempts = await tx.attempt.findMany({ where: { quizId, studentId, submittedAt: { not: null } }, orderBy: { submittedAt: 'desc' } });
    const { title, maxPoints } = await tx.assignment.findUniqueOrThrow({ where: { id: quizId } });
    const waits = !attempts.length || attempts.some((attempt) => attempt.points === null);
    const points = old.excused || waits ? null : Math.max(...attempts.map((attempt) => attempt.points!));
    const changed = points !== old.points;
    await tx.submission.update({ where: { id: old.id }, data: { submittedAt: attempts[0]?.submittedAt ?? null, points, percent: points === null ? null : Math.min(100, (points / maxPoints) * 100), gradedAt: points === null ? null : changed ? new Date() : old.gradedAt } });
    if (!changed || !actor) return;
    const show = (value: number | null) => ({ work: title, grade: value === null ? 'NONE' : `${value} / ${maxPoints}`.replaceAll('.', ',') });
    await this.audit.write({ action: 'grade.changed', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: studentId }, before: show(old.points), after: show(points) }, tx);
  }

  async lockSubmission(tx: Tx, assignmentId: string, studentId: string) {
    await tx.submission.createMany({ data: { assignmentId, studentId }, skipDuplicates: true });
    await tx.$queryRaw`SELECT "id" FROM "Submission" WHERE "assignmentId" = ${assignmentId}::uuid AND "studentId" = ${studentId}::uuid FOR UPDATE`;
    return tx.submission.findUniqueOrThrow({ where: { assignmentId_studentId: { assignmentId, studentId } } });
  }

  /** Quizin ayarını dəyişən FOR UPDATE, cəhd başlayan və canlı cavab göndərən FOR SHARE alır. */
  async lockQuiz(tx: Tx, id: string, mode: 'write' | 'read'): Promise<QuizData> {
    if (mode === 'write') await tx.$queryRaw`SELECT "id" FROM "Quiz" WHERE "id" = ${id}::uuid FOR UPDATE`;
    else await tx.$queryRaw`SELECT "id" FROM "Quiz" WHERE "id" = ${id}::uuid FOR SHARE`;
    return this.load(id, tx);
  }
}

export const over = () => fail(409, 'ATTEMPT_OVER', 'Vaxt bitib və iş təhvil verilib. Bu cavab qəbul olunmadı');
