import { Inject, Injectable } from '@nestjs/common';
import { type answersSchema, ANSWER_GRACE_MS, type AnswerValue, type CourseFileKind, isAudio, type ProctorKind, type StudentAttempt, type StudentQuiz } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import { Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { fileRef } from './course-files.service.js';
import { cellOf } from './gradebook.service.js';
import { MembershipService } from './membership.service.js';
import { cleanAnswer, type LayoutRow, orderOf, publicQuestion, shuffle } from './questions.js';
import { closesAt, deadlineOf, layoutOf, liveState, over, QuizCore, type QuizData, rowOf, type Tx } from './quiz-core.service.js';
import { reviewAnswers } from './quizzes.service.js';

const MAX_EVENTS = 300;
const LIVE_GRACE_MS = 2000;
type Extra = { extraMinutes: number; extraAttempts: number; until: Date | null } | null;

/** Quiz və imtahan: şagird tərəfi. Buradan çıxan heç bir cavabda bitməmiş işin düzgün cavabı yoxdur. */
@Injectable()
export class AttemptsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(QuizCore) private readonly core: QuizCore,
    @Inject(LiveService) private readonly live: LiveService,
  ) {}

  async intro(actor: Actor, id: string): Promise<StudentQuiz> {
    const quiz = await this.visible(actor, id);
    for (const attempt of await this.prisma.attempt.findMany({ where: { quizId: id, studentId: actor.id, submittedAt: null } })) await this.core.expire(attempt);
    const [attempts, extra, submission, enrollment] = await Promise.all([
      this.prisma.attempt.findMany({ where: { quizId: id, studentId: actor.id }, orderBy: { number: 'asc' } }),
      this.prisma.quizStudent.findUnique({ where: { quizId_studentId: { quizId: id, studentId: actor.id } } }),
      this.prisma.submission.findUnique({ where: { assignmentId_studentId: { assignmentId: id, studentId: actor.id } } }),
      this.prisma.enrollment.findUniqueOrThrow({ where: { groupId_studentId: { groupId: quiz.assignment.groupId, studentId: actor.id } } }),
    ]);
    const running = attempts.find((attempt) => !attempt.submittedAt)?.id ?? null;
    const reason = running ? null : this.refusal(quiz, extra, attempts.length, submission?.excused ?? false);
    const { state, percent, points } = cellOf({ ...quiz.assignment, quiz }, submission, enrollment.joinedAt, new Date());
    return {
      ...this.core.info(quiz), state, percent, points, until: closesAt(quiz.assignment.dueAt, extra).toISOString(), live: liveState(quiz), left: Math.max(0, quiz.attempts + (extra?.extraAttempts ?? 0) - attempts.length), running, canStart: !running && !reason, reason,
      results: attempts.filter((attempt) => attempt.submittedAt).map((attempt) => ({ id: attempt.id, number: attempt.number, startedAt: attempt.startedAt.toISOString(), submittedAt: attempt.submittedAt!.toISOString(), auto: attempt.auto, points: attempt.points })),
    };
  }

  private refusal(quiz: QuizData, extra: Extra, used: number, excused: boolean): string | null {
    const now = new Date();
    if (quiz.assignment.group.archivedAt) return 'Qrup arxivdədir';
    if (excused) return 'Müəllim səni bu işdən azad edib';
    if (quiz.mode === 'LIVE') return quiz.endedAt ? 'Canlı quiz bitib' : quiz.liveAt ? (used ? 'Sən artıq qoşulmusan' : null) : 'Müəllim canlı quizi hələ açmayıb';
    if (quiz.opensAt && quiz.opensAt > now) return 'Hələ başlamayıb';
    if (closesAt(quiz.assignment.dueAt, extra) <= now) return 'Vaxt bitib';
    if (used >= quiz.attempts + (extra?.extraAttempts ?? 0)) return 'Bütün cəhdlər istifadə olunub';
    return null;
  }

  /** Davam edən cəhd varsa, yenisi açılmır: şagird qaldığı yerə qayıdır. */
  async start(actor: Actor, id: string): Promise<{ id: string }> {
    const { assignment } = await this.visible(actor, id);
    await this.members.student(actor, assignment.groupId, true);
    const existing = await this.running(actor, id);
    if (existing) return existing;
    try {
      const attempt = await this.prisma.$transaction(async (tx) => {
        const quiz = await this.core.lockQuiz(tx, id, 'read');
        const extra = await tx.quizStudent.findUnique({ where: { quizId_studentId: { quizId: id, studentId: actor.id } } });
        const used = await tx.attempt.findMany({ where: { quizId: id, studentId: actor.id } });
        const submission = await tx.submission.findUnique({ where: { assignmentId_studentId: { assignmentId: id, studentId: actor.id } } });
        const reason = this.refusal(quiz, extra, used.length, submission?.excused ?? false);
        if (reason) throw fail(409, 'NOT_ACCEPTED', reason);
        const startedAt = new Date();
        return tx.attempt.create({ data: { quizId: id, studentId: actor.id, number: used.length + 1, startedAt, deadlineAt: quiz.mode === 'LIVE' ? null : deadlineOf(quiz, quiz.assignment.dueAt, extra, startedAt), layout: this.layout(quiz), team: await this.team(tx, quiz), sessionId: actor.sessionId } });
      });
      if (attempt.deadlineAt === null) this.live.quizChanged(id);
      return { id: attempt.id };
    } catch (error) {
      // İki dəfə basılıb: birinci cəhd qalır.
      const first = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' ? await this.running(actor, id) : null;
      if (first) return first;
      throw error;
    }
  }

  private async running(actor: Actor, quizId: string) {
    const attempt = await this.prisma.attempt.findFirst({ where: { quizId, studentId: actor.id, submittedAt: null } });
    return attempt && !(await this.core.expire(attempt)) ? { id: attempt.id } : null;
  }

  private layout(quiz: QuizData): LayoutRow[] {
    const pools = read<{ take: number }[]>(quiz.pools);
    const chosen = [...quiz.questions.filter((item) => item.pool === null), ...pools.flatMap(({ take }, index) => shuffle(quiz.questions.filter((item) => item.pool === index)).slice(0, take))];
    return (quiz.shuffleQuestions ? shuffle(chosen) : chosen).map((item) => ({ id: item.id, order: orderOf(rowOf(item).question, quiz.shuffleOptions) }));
  }

  /** Quiz başlayandan sonra qoşulan ən az adamlı komandaya düşür. */
  private async team(tx: Tx, quiz: QuizData): Promise<number | null> {
    if (!quiz.teams || quiz.liveIndex === null) return null;
    const counts = await tx.attempt.groupBy({ by: ['team'], where: { quizId: quiz.id }, _count: true });
    const size = (team: number) => counts.find((item) => item.team === team)?._count ?? 0;
    return Array.from({ length: quiz.teams }, (_, index) => index + 1).sort((a, b) => size(a) - size(b))[0]!;
  }

  async view(actor: Actor, id: string): Promise<StudentAttempt> {
    const found = await this.mine(actor, id);
    await this.core.expire(found);
    await this.device(found, actor);
    const attempt = await this.prisma.attempt.findUniqueOrThrow({ where: { id }, include: { answers: { include: { file: true } } } });
    const quiz = await this.core.load(attempt.quizId);
    const rows = quiz.questions.map(rowOf);
    const layout = layoutOf(attempt);
    const base = { id, quiz: this.core.info(quiz), number: attempt.number };
    if (!attempt.submittedAt) {
      if (quiz.mode === 'LIVE') throw fail(409, 'LIVE_QUIZ', 'Bu quiz canlıdır, sualları müəllim açır');
      return {
        ...base, state: 'running', remaining: attempt.deadlineAt && Math.max(0, attempt.deadlineAt.getTime() - Date.now()),
        questions: layout.map(({ id: questionId, order }) => publicQuestion(rows.find((row) => row.id === questionId)!, order)),
        answers: Object.fromEntries(attempt.answers.map((answer) => [answer.questionId, read<AnswerValue>(answer.value)])),
        files: Object.fromEntries(attempt.answers.flatMap((answer) => (answer.file ? [[answer.questionId, fileRef(answer.file)]] : []))),
      };
    }
    const open = quiz.review && (await this.core.finished(quiz));
    return {
      ...base, state: 'finished', submittedAt: attempt.submittedAt.toISOString(), auto: attempt.auto, points: attempt.points,
      answers: open ? reviewAnswers(rows, layout, attempt.answers) : null,
      feedback: attempt.points === null ? [] : attempt.answers.filter((answer) => answer.feedback).map((answer) => ({ text: rows.find((row) => row.id === answer.questionId)!.question.text, feedback: answer.feedback })),
    };
  }

  async save(actor: Actor, id: string, { answers }: z.output<typeof answersSchema>) {
    const found = await this.mine(actor, id);
    if (await this.core.expire(found)) throw over();
    await this.device(found, actor);
    await this.prisma.$transaction(async (tx) => {
      const quiz = await this.core.lockQuiz(tx, found.quizId, 'read');
      await tx.$queryRaw`SELECT "id" FROM "Attempt" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const attempt = await tx.attempt.findUniqueOrThrow({ where: { id } });
      if (attempt.submittedAt || (attempt.deadlineAt && attempt.deadlineAt.getTime() + ANSWER_GRACE_MS < Date.now())) throw over();
      const layout = layoutOf(attempt);
      for (const { questionId, value } of answers) {
        const row = quiz.questions.find((item) => item.id === questionId);
        if (!row || !layout.some((item) => item.id === questionId)) throw notFound();
        if (quiz.mode === 'LIVE' && (quiz.questions.indexOf(row) !== quiz.liveIndex || liveState(quiz, Date.now() - LIVE_GRACE_MS) !== 'QUESTION')) throw fail(409, 'QUESTION_CLOSED', 'Bu sual bağlanıb');
        const { question } = rowOf(row);
        const clean = cleanAnswer(question, value);
        if (clean === undefined) throw fail(400, 'BAD_ANSWER', 'Cavab bu suala uyğun deyil. Səhifəni yenilə');
        const fileId = question.answer.type === 'AUDIO' && clean !== null ? await this.voice(tx, actor, clean as string) : null;
        const data = { value: clean ?? Prisma.DbNull, fileId, savedAt: new Date() };
        await tx.answer.upsert({ where: { attemptId_questionId: { attemptId: id, questionId } }, create: { attemptId: id, questionId, ...data }, update: data });
      }
    });
    if (found.deadlineAt === null) this.live.quizAnswered(found.quizId);
  }

  private async voice(tx: Tx, actor: Actor, fileId: string) {
    const file = await tx.courseFile.findFirst({ where: { id: fileId, ownerId: actor.id } });
    if (!file || !isAudio(file.kind as CourseFileKind)) throw fail(409, 'STALE', 'Səs yazısı tapılmadı. Yenidən yaz');
    return file.id;
  }

  async submit(actor: Actor, id: string) {
    const attempt = await this.mine(actor, id);
    if (attempt.deadlineAt === null) throw fail(409, 'LIVE_QUIZ', 'Canlı quizi müəllim bitirir');
    // Vaxt bitəndə brauzer də göndərir: son an təhvil vaxtı kimi yazılır.
    const late = attempt.deadlineAt.getTime() <= Date.now();
    await this.prisma.$transaction((tx) => this.core.finish(tx, id, { at: late ? attempt.deadlineAt! : new Date(), auto: late }));
  }

  async event(actor: Actor, id: string, kind: ProctorKind) {
    const attempt = await this.mine(actor, id);
    if (attempt.submittedAt || !attempt.quiz.proctor) return;
    if ((await this.prisma.proctorEvent.count({ where: { attemptId: id } })) < MAX_EVENTS) await this.prisma.proctorEvent.create({ data: { attemptId: id, kind } });
  }

  /** İkinci cihaz: işə mane olmur, yalnız müəllimə siqnal gedir. Dəqiqədə ən çox bir dəfə yazılır. */
  private async device(attempt: Awaited<ReturnType<AttemptsService['mine']>>, actor: Actor) {
    // Admin baxanda şagirdin adına "ikinci cihaz" yazılmasın.
    if (actor.viewer) return;
    if (attempt.submittedAt || attempt.sessionId === actor.sessionId) return;
    await this.prisma.attempt.update({ where: { id: attempt.id }, data: { sessionId: actor.sessionId } });
    if (!attempt.quiz.proctor) return;
    const recent = await this.prisma.proctorEvent.count({ where: { attemptId: attempt.id, kind: 'SECOND_DEVICE', at: { gt: new Date(Date.now() - 60_000) } } });
    if (!recent) await this.event(actor, attempt.id, 'SECOND_DEVICE');
  }

  private async mine(actor: Actor, id: string) {
    const attempt = await this.prisma.attempt.findUnique({ where: { id }, include: { quiz: { include: { assignment: true } } } });
    if (!attempt || attempt.studentId !== actor.id) throw notFound();
    await this.members.student(actor, attempt.quiz.assignment.groupId);
    return attempt;
  }

  private async visible(actor: Actor, id: string) {
    const quiz = await this.core.load(id);
    await this.members.student(actor, quiz.assignment.groupId);
    if (!quiz.assignment.publishedAt) throw notFound();
    return quiz;
  }
}
