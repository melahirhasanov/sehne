import { Inject, Injectable } from '@nestjs/common';
import { type Achievement, type AnswerValue, isManual, PRACTICE_SIZE, type PracticeResult, type PracticeSet, type QuestionInput, TOPIC_MIN_ANSWERS, type TopicRow, WEAK_PERCENT } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { read } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { achievementsOf, topicPercents } from './achievements.js';
import { GradebookService } from './gradebook.service.js';
import { cleanAnswer, orderOf, publicQuestion, scoreAnswer, shuffle } from './questions.js';
import { layoutOf, QuizCore } from './quiz-core.service.js';

const DAYS_90 = 90 * 86_400_000;
type Item = { id: string; question: QuestionInput };
/** Fayllı sualın faylına bankdan icazə yoxdur, açıq cavabı isə müəllim yoxlamalıdır. */
const usable = ({ answer, fileId }: QuestionInput) => !isManual(answer.type) && answer.type !== 'HOTSPOT' && fileId === null;

/** Zəif mövzular, onların məşqi və nailiyyətlər. Məşq qiymətə təsir etmir. */
@Injectable()
export class PracticeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(QuizCore) private readonly quizzes: QuizCore,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  /** Bitmiş quizlər: davam edən quizin nəticəsi buradan sızmasın. */
  private async papers(studentId: string) {
    const attempts = await this.prisma.attempt.findMany({ where: { studentId, submittedAt: { not: null } }, include: { answers: true, quiz: { include: { questions: { include: { file: true } }, assignment: { include: { group: true } } } } } });
    const done = await Promise.all(attempts.map((attempt) => this.quizzes.finished(attempt.quiz)));
    return attempts.filter((_, index) => done[index]);
  }

  /** Məşq sualları: qrup müəllimlərinin bankda icazə verdiyi və cavabları açılmış quizlərin sualları. */
  private async pool(studentId: string, papers: Awaited<ReturnType<PracticeService['papers']>>): Promise<Item[]> {
    const own = { some: { studentId, leftAt: null } } satisfies Prisma.EnrollmentListRelationFilter;
    const bank = await this.prisma.bankQuestion.findMany({ where: { practice: true, owner: { teaches: { some: { group: { archivedAt: null, enrollments: own } } } } }, take: 5000 });
    const items: Item[] = [
      ...bank.map((row) => ({ id: row.id, question: read<QuestionInput>(row.content) })),
      ...papers.filter(({ quiz }) => quiz.review).flatMap(({ quiz }) => quiz.questions.map((row) => ({ id: row.id, question: read<QuestionInput>(row.content) }))),
    ];
    const seen = new Set<string>();
    return items.filter(({ question }) => {
      const key = `${question.topic}\n${question.text}\n${JSON.stringify(question.answer)}`;
      if (!question.topic || !usable(question) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async topics(actor: Actor): Promise<TopicRow[]> {
    const papers = await this.papers(actor.id);
    const answers = papers.flatMap((attempt) =>
      layoutOf(attempt).flatMap(({ id }) => {
        const row = attempt.quiz.questions.find((item) => item.id === id);
        if (!row) return [];
        const answer = attempt.answers.find((item) => item.questionId === id);
        // Müəllim hələ yoxlamayıb.
        if (answer && answer.value !== null && answer.points === null) return [];
        return [{ topic: read<QuestionInput>(row.content).topic, share: (answer?.points ?? 0) / row.points }];
      }),
    );
    const [pool, practice] = await Promise.all([this.pool(actor.id, papers), this.prisma.practiceAnswer.findMany({ where: { studentId: actor.id, at: { gt: new Date(Date.now() - DAYS_90) } } })]);
    const practiced = new Map(topicPercents(practice).map((row) => [row.topic, row]));
    return topicPercents(answers)
      .filter((row) => row.answers >= TOPIC_MIN_ANSWERS)
      .map((row) => {
        const done = practiced.get(row.topic);
        return { ...row, weak: row.percent < WEAK_PERCENT, questions: pool.filter((item) => item.question.topic === row.topic).length, practiced: done ? { answers: done.answers, percent: done.percent } : null };
      })
      .sort((a, b) => a.percent - b.percent || a.topic.localeCompare(b.topic, 'az'));
  }

  async set(actor: Actor, topic: string): Promise<PracticeSet> {
    const items = (await this.pool(actor.id, await this.papers(actor.id))).filter((item) => item.question.topic === topic);
    if (!items.length) throw notFound();
    return { topic, questions: shuffle(items).slice(0, PRACTICE_SIZE).map(({ id, question }) => publicQuestion({ id, question, points: 1, file: null }, orderOf(question, true))) };
  }

  async answer(actor: Actor, id: string, value: unknown): Promise<PracticeResult> {
    await this.limits.hit('practice', actor.id, 300, 60);
    const item = (await this.pool(actor.id, await this.papers(actor.id))).find((row) => row.id === id);
    if (!item) throw notFound();
    const clean = cleanAnswer(item.question, (value ?? null) as AnswerValue);
    if (clean === undefined) throw fail(400, 'BAD_ANSWER', 'Cavab bu suala uyğun deyil');
    const share = scoreAnswer(item.question, clean) ?? 0;
    // Boş göndərilən cavab məşq sayılmır.
    if (clean !== null) await this.prisma.practiceAnswer.create({ data: { studentId: actor.id, topic: item.question.topic, share } });
    return { share, solution: { answer: item.question.answer, explanation: item.question.explanation } };
  }

  async achievements(studentId: string): Promise<Achievement[]> {
    const [enrollments, practice, certificates] = await Promise.all([
      this.prisma.enrollment.findMany({ where: { studentId, leftAt: null }, select: { groupId: true } }),
      this.prisma.practiceAnswer.findMany({ where: { studentId }, select: { at: true }, orderBy: { at: 'asc' }, take: 20 }),
      this.prisma.certificate.findMany({ where: { studentId, revokedAt: null }, select: { issuedAt: true } }),
    ]);
    const books = [];
    for (const { groupId } of enrollments) books.push(await this.gradebook.load(groupId));
    const own = books.flatMap((book) => book.students.filter((item) => item.student.id === studentId));
    return achievementsOf({
      works: own.flatMap((item) => item.works.map(({ work, submission, cell }) => ({ category: work.category, quiz: work.quiz !== null, dueAt: submission?.dueAt ?? work.dueAt, submittedAt: submission?.submittedAt ?? null, percent: cell.state === 'graded' ? cell.percent : null, at: submission?.gradedAt ?? work.dueAt }))),
      attendance: own.flatMap((item) => item.attendance.map(({ lesson, status }) => ({ status, at: lesson.startsAt }))),
      practice: practice.map((row) => row.at),
      certificates: certificates.map((row) => row.issuedAt),
    });
  }
}
