import { Inject, Injectable } from '@nestjs/common';
import { type AnswerValue, isManual, type LiveAction, type LiveCell, type LiveGoal, type LiveTeam, type StudentLive, type TeacherLive } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { byName, PERSON } from './gradebook.service.js';
import { MembershipService } from './membership.service.js';
import { publicQuestion, scoreAnswer, shuffle } from './questions.js';
import { layoutOf, liveState, QuizCore, type QuizData, rowOf } from './quiz-core.service.js';
import { QuizzesService } from './quizzes.service.js';

const FORGOTTEN_MS = 12 * 3_600_000;
const stale = () => fail(409, 'STALE', 'Quizin vəziyyəti dəyişib. Səhifə yeniləndi, bir də bax');

/** Canlı quiz: sualı müəllim açır və bağlayır, cavablar dərhal cədvələ düşür. */
@Injectable()
export class LiveQuizService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(QuizCore) private readonly core: QuizCore,
    @Inject(QuizzesService) private readonly quizzes: QuizzesService,
    @Inject(LiveService) private readonly live: LiveService,
  ) {}

  private async students(quiz: QuizData) {
    const [enrollments, attempts] = await Promise.all([
      this.prisma.enrollment.findMany({ where: { groupId: quiz.assignment.groupId, leftAt: null }, include: { student: PERSON } }),
      this.prisma.attempt.findMany({ where: { quizId: quiz.id }, include: { student: PERSON, answers: true } }),
    ]);
    const rows = quiz.questions.map(rowOf);
    const cells = (attempt: (typeof attempts)[number] | undefined): LiveCell[] =>
      rows.map((row, index) => {
        const answer = index <= (quiz.liveIndex ?? -1) ? attempt?.answers.find((item) => item.questionId === row.id) : undefined;
        const value = answer ? read<AnswerValue>(answer.value) : null;
        if (value === null) return 'none';
        const share = scoreAnswer(row.question, value);
        return share === null ? 'check' : share >= 1 ? 'right' : share > 0 ? 'part' : 'wrong';
      });
    return { attempts, list: enrollments.toSorted((a, b) => byName(a.student, b.student)).map(({ student }) => { const attempt = attempts.find((item) => item.studentId === student.id); return { ...student, joined: Boolean(attempt), team: attempt?.team ?? null, cells: cells(attempt) }; }) };
  }

  /** closed: yalnız bağlanmış suallar sayılır ki, şagird cavabının düz olduğunu xətdən oxumasın. */
  private goal(quiz: QuizData, students: TeacherLive['students'], closed: boolean): LiveGoal | null {
    if (!quiz.teams || quiz.liveIndex === null) return null;
    const until = liveState(quiz) === 'QUESTION' && closed ? quiz.liveIndex : quiz.liveIndex + 1;
    const own = students.filter((student) => student.team !== null);
    const right = (cells: LiveCell[]) => cells.slice(0, until).filter((cell) => cell === 'right').length;
    const teams = Array.from({ length: quiz.teams }, (_, index): LiveTeam => { const members = own.filter((student) => student.team === index + 1); return { name: index + 1, members: members.map((student) => student.name), correct: members.reduce((sum, student) => sum + right(student.cells), 0) }; }).filter((team) => team.members.length);
    const counted = quiz.questions.filter((item) => !isManual(rowOf(item).question.answer.type)).length;
    return { reached: teams.reduce((sum, team) => sum + team.correct, 0), target: Math.max(1, Math.ceil((own.length * counted * quiz.goal) / 100)), teams };
  }
  private remaining = (quiz: QuizData) => (liveState(quiz) === 'QUESTION' && quiz.liveEndsAt ? quiz.liveEndsAt.getTime() - Date.now() : null);

  async teacher(actor: Actor, id: string): Promise<TeacherLive> {
    const quiz = await this.quizzes.own(actor, id);
    if (quiz.mode !== 'LIVE') throw notFound();
    const { attempts, list } = await this.students(quiz);
    const current = quiz.liveIndex === null ? undefined : quiz.questions[quiz.liveIndex];
    const counts = new Map<string, number>();
    for (const attempt of attempts) {
      const value = read<AnswerValue>(attempt.answers.find((item) => item.questionId === current?.id)?.value ?? null);
      for (const key of Array.isArray(value) ? value : typeof value === 'object' || value === null ? [] : [value]) counts.set(String(key), (counts.get(String(key)) ?? 0) + 1);
    }
    const kind = current && rowOf(current).question.answer.type;
    return {
      state: liveState(quiz), index: quiz.liveIndex, remaining: this.remaining(quiz), total: quiz.questions.length, question: current ? { ...rowOf(current), pool: null } : null, questions: quiz.questions.map((item) => ({ id: item.id, text: rowOf(item).question.text })), students: list,
      choices: kind === 'SINGLE' || kind === 'MULTI' || kind === 'TRUE_FALSE' ? [...counts].map(([key, count]) => ({ id: key, count })) : [], goal: this.goal(quiz, list, false),
    };
  }

  async student(actor: Actor, id: string): Promise<StudentLive> {
    const quiz = await this.core.load(id);
    await this.members.student(actor, quiz.assignment.groupId);
    const attempt = await this.prisma.attempt.findFirst({ where: { quizId: id, studentId: actor.id }, include: { answers: true } });
    if (quiz.mode !== 'LIVE' || !attempt) throw notFound();
    const state = liveState(quiz);
    const current = state === 'QUESTION' && quiz.liveIndex !== null ? quiz.questions[quiz.liveIndex]! : null;
    const goal = quiz.teams ? this.goal(quiz, (await this.students(quiz)).list, true) : null;
    const team = goal?.teams.find((item) => item.name === attempt.team);
    return {
      state, index: quiz.liveIndex, total: quiz.questions.length, remaining: this.remaining(quiz), attempt: attempt.id,
      question: current && publicQuestion(rowOf(current), layoutOf(attempt).find((item) => item.id === current.id)?.order ?? []),
      value: current ? read<AnswerValue>(attempt.answers.find((item) => item.questionId === current.id)?.value ?? null) : null,
      team: team ? { name: team.name, members: team.members } : null, goal: goal && { reached: goal.reached, target: goal.target },
    };
  }

  async act(actor: Actor, id: string, { action, seen }: { action: LiveAction; seen: number | null }) {
    await this.quizzes.own(actor, id, true);
    await this.prisma.$transaction(async (tx) => {
      const quiz = await this.core.lockQuiz(tx, id, 'write');
      if (quiz.mode !== 'LIVE') throw notFound();
      const state = liveState(quiz);
      if (action === 'open') {
        if (!quiz.assignment.publishedAt) throw fail(409, 'DRAFT', 'Əvvəl quizi qrupa göndər');
        if (state === 'IDLE') await tx.quiz.update({ where: { id }, data: { liveAt: new Date() } });
        return;
      }
      if (state === 'IDLE' || state === 'ENDED' || seen !== quiz.liveIndex) throw stale();
      if (action === 'close') return void (await tx.quiz.update({ where: { id }, data: { liveOpen: false } }));
      if (action === 'end') return this.end(tx, quiz);
      const index = quiz.liveIndex === null ? 0 : quiz.liveIndex + 1;
      if (index >= quiz.questions.length) throw stale();
      if (quiz.liveIndex === null && quiz.teams) {
        const joined = shuffle(await tx.attempt.findMany({ where: { quizId: id }, select: { id: true } }));
        for (const [position, attempt] of joined.entries()) await tx.attempt.update({ where: { id: attempt.id }, data: { team: (position % quiz.teams) + 1 } });
      }
      await tx.quiz.update({ where: { id }, data: { liveIndex: index, liveOpen: true, liveEndsAt: quiz.seconds ? new Date(Date.now() + quiz.seconds * 1000) : null } });
    });
    this.live.quizChanged(id);
  }

  /** Sual verilməyibsə, otaq bağlanır və heç kim bal almır. Verilməyən suallar hesaba düşmür. */
  private async end(tx: Parameters<QuizCore['finish']>[0], quiz: QuizData) {
    const { id } = quiz;
    if (quiz.liveIndex === null) {
      await tx.attempt.deleteMany({ where: { quizId: id } });
      await tx.quiz.update({ where: { id }, data: { liveAt: null } });
      return;
    }
    const now = new Date();
    const asked = quiz.questions.slice(0, quiz.liveIndex + 1);
    await tx.assignment.update({ where: { id }, data: { dueAt: now, maxPoints: asked.reduce((sum, item) => sum + item.points, 0) } });
    await tx.quiz.update({ where: { id }, data: { endedAt: now, liveOpen: false } });
    for (const attempt of await tx.attempt.findMany({ where: { quizId: id, submittedAt: null } })) {
      await tx.attempt.update({ where: { id: attempt.id }, data: { layout: layoutOf(attempt).filter((row) => asked.some((item) => item.id === row.id)) } });
      await this.core.finish(tx, attempt.id, { at: now, auto: false });
    }
  }

  /** Müəllim bitirməyi unudubsa, 12 saatdan sonra bağlanır. */
  async sweep() {
    for (const { id } of await this.prisma.quiz.findMany({ where: { mode: 'LIVE', endedAt: null, liveAt: { lt: new Date(Date.now() - FORGOTTEN_MS) } }, select: { id: true } })) {
      await this.prisma.$transaction(async (tx) => {
        const quiz = await this.core.lockQuiz(tx, id, 'write');
        if (quiz.liveAt && !quiz.endedAt) await this.end(tx, quiz);
      });
      this.live.quizChanged(id);
    }
  }
}
