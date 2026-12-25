import { Inject, Injectable } from '@nestjs/common';
import { type AdminPollRow, type AdminStage, type EventLiveSettings, type EventPollInput, type LivePollView, type LiveQuestion, type Locale, type QuestionStatus, stageRoom, type StageScreen, type StageView } from '@sehne/shared';
import { toString as qrSvg } from 'qrcode';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { visible } from '../events/catalog.service.js';
import { text } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { stageOpen } from './stage-open.js';
import { trace } from './visitor.js';

const OFF: EventLiveSettings = { questionsOpen: false, moderated: true, certificates: false };
const SHOWN: QuestionStatus[] = ['ON_SCREEN', 'SHOWN', 'ANSWERED'];
const MAX_SHOWN = 200;
type QuestionRow = Prisma.EventQuestionGetPayload<{ include: { _count: { select: { votes: true } } } }>;
type PollRow = Prisma.EventPollGetPayload<{ include: { votes: true } }>;

const settingsOf = (row: EventLiveSettings | null): EventLiveSettings => (row ? { questionsOpen: row.questionsOpen, moderated: row.moderated, certificates: row.certificates } : OFF);
/** Ekrandakı birinci, cavablananlar axırda, aradakılar səsə görə. */
const order = (a: QuestionRow, b: QuestionRow) => rank(a) - rank(b) || b._count.votes - a._count.votes || (a.id < b.id ? -1 : 1);
const rank = ({ status }: QuestionRow) => ({ ON_SCREEN: 0, WAITING: 1, SHOWN: 1, ANSWERED: 2, HIDDEN: 3 })[status];

/** Zalda telefondan sual və səsvermə. Giriş və ad lazım deyil. */
@Injectable()
export class StageService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async event(slug: string) {
    const event = await this.prisma.event.findFirst({ where: { AND: [visible(), { slug }] }, include: { live: true } });
    if (!event) throw notFound();
    return event;
  }
  private changed(slug: string, onlyAdmin = false) {
    this.live.soon(`${stageRoom(slug)}:admin`);
    if (!onlyAdmin) this.live.soon(stageRoom(slug));
  }

  // İştirakçı

  async view(slug: string, visitor: string, locale: Locale): Promise<StageView> {
    const event = await this.event(slug);
    const own = trace(this.env.TICKET_SECRET, event.id, visitor);
    const settings = settingsOf(event.live);
    const [questions, polls] = await Promise.all([
      this.prisma.eventQuestion.findMany({ where: { eventId: event.id, OR: [{ status: { in: SHOWN } }, { status: 'WAITING', visitor: own }] }, include: COUNT, orderBy: { votes: { _count: 'desc' } }, take: MAX_SHOWN }),
      this.prisma.eventPoll.findMany({ where: { eventId: event.id, status: { in: ['OPEN', 'CLOSED'] } }, include: { votes: true }, orderBy: { id: 'desc' }, take: 20 }),
    ]);
    const voted = new Set((await this.prisma.eventQuestionVote.findMany({ where: { visitor: own, questionId: { in: questions.map((row) => row.id) } } })).map((row) => row.questionId));
    return { title: text(event.title, locale), slug, open: stageOpen(event), questionsOpen: settings.questionsOpen, moderated: settings.moderated, questions: questions.sort(order).map((row) => question(row, voted.has(row.id), row.visitor === own)), polls: polls.sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN')).map((row) => pollView(row, own)) };
  }

  private async writable(slug: string, visitor: string) {
    const event = await this.event(slug);
    if (!stageOpen(event)) throw fail(409, 'STAGE_CLOSED', 'Bu tədbirdə sual və səsvermə artıq bağlanıb');
    return { event, own: trace(this.env.TICKET_SECRET, event.id, visitor) };
  }

  async ask(slug: string, visitor: string, input: { text: string; name: string }) {
    const { event, own } = await this.writable(slug, visitor);
    const settings = settingsOf(event.live);
    if (!settings.questionsOpen) throw fail(409, 'QUESTIONS_CLOSED', 'Sual qəbulu hazırda bağlıdır');
    await this.limits.hit('stage-ask', own, 5, 5);
    await this.prisma.eventQuestion.create({ data: { ...input, eventId: event.id, visitor: own, status: settings.moderated ? 'WAITING' : 'SHOWN' } });
    this.changed(slug, settings.moderated);
  }

  async upvote(slug: string, visitor: string, id: string, on: boolean) {
    const { event, own } = await this.writable(slug, visitor);
    await this.limits.hit('stage-vote', own, 60, 1);
    if (!(await this.prisma.eventQuestion.count({ where: { id, eventId: event.id, status: { in: ['SHOWN', 'ON_SCREEN'] } } }))) throw notFound();
    if (on) await this.prisma.eventQuestionVote.createMany({ data: { questionId: id, visitor: own }, skipDuplicates: true });
    else await this.prisma.eventQuestionVote.deleteMany({ where: { questionId: id, visitor: own } });
    this.changed(slug);
  }

  /** Səsvermə açıq olduqca fikrini dəyişmək olar. */
  async vote(slug: string, visitor: string, id: string, option: number) {
    const { event, own } = await this.writable(slug, visitor);
    await this.limits.hit('stage-vote', own, 60, 1);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "EventPoll" WHERE "id" = ${id}::uuid FOR SHARE`;
      const poll = await tx.eventPoll.findFirst({ where: { id, eventId: event.id, status: { not: 'DRAFT' } } });
      if (!poll || option >= poll.options.length) throw notFound();
      if (poll.status !== 'OPEN') throw fail(409, 'POLL_CLOSED', 'Səsvermə bitib');
      await tx.eventPollVote.upsert({ where: { pollId_visitor: { pollId: id, visitor: own } }, create: { pollId: id, visitor: own, option }, update: { option } });
    });
    this.changed(slug);
  }

  /** Zaldakı böyük ekran. */
  async screen(slug: string): Promise<StageScreen> {
    const event = await this.event(slug);
    const url = `${this.env.WEB_ORIGIN}/tedbirler/${slug}/canli`;
    const [current, top, poll, svg] = await Promise.all([
      this.prisma.eventQuestion.findFirst({ where: { eventId: event.id, status: 'ON_SCREEN' } }),
      this.prisma.eventQuestion.findMany({ where: { eventId: event.id, status: 'SHOWN' }, include: COUNT, orderBy: [{ votes: { _count: 'desc' } }, { id: 'asc' }], take: 4 }),
      this.prisma.eventPoll.findFirst({ where: { eventId: event.id, onScreen: true, status: { not: 'DRAFT' } }, include: { votes: true } }),
      qrSvg(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }),
    ]);
    return { title: text(event.title, 'az'), url, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, questionsOpen: stageOpen(event) && settingsOf(event.live).questionsOpen, question: current && { text: current.text, name: current.name }, top: top.map((row) => ({ id: row.id, text: row.text, votes: row._count.votes })), poll: poll && pollView(poll, null) };
  }

  // Moderator

  private async own(id: string) {
    const event = await this.prisma.event.findFirst({ where: { id, deletedAt: null }, include: { live: true } });
    if (!event) throw notFound();
    return event;
  }

  async admin(id: string): Promise<AdminStage> {
    const event = await this.own(id);
    const [questions, polls] = await Promise.all([
      this.prisma.eventQuestion.findMany({ where: { eventId: id }, include: COUNT, orderBy: { id: 'desc' }, take: 500 }),
      this.prisma.eventPoll.findMany({ where: { eventId: id }, include: { votes: true }, orderBy: { id: 'desc' } }),
    ]);
    return { title: text(event.title, 'az'), slug: event.slug, onSite: event.status === 'PUBLISHED' && event.publishAt !== null && event.publishAt <= new Date(), open: stageOpen(event), settings: settingsOf(event.live), questions: questions.sort(order).map((row) => question(row, false, false)), polls: polls.map(adminPoll) };
  }

  async settings(actor: Actor, id: string, input: EventLiveSettings) {
    const event = await this.own(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.eventLive.upsert({ where: { eventId: id }, create: { eventId: id, ...input }, update: input });
      await this.audit.write({ action: 'live.settings', actorId: actor.id, ip: actor.ip, target: { type: 'event', id }, before: settingsOf(event.live), after: input }, tx);
    });
    this.changed(event.slug);
  }

  async setQuestion(actor: Actor, id: string, status: QuestionStatus) {
    const row = await this.prisma.eventQuestion.findUnique({ where: { id }, include: { event: true } });
    if (!row) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      // Ekranda bir sual olur. Növbəti çıxanda əvvəlki cavablanmış sayılır.
      if (status === 'ON_SCREEN') {
        await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${row.eventId}::uuid FOR NO KEY UPDATE`;
        await tx.eventQuestion.updateMany({ where: { eventId: row.eventId, status: 'ON_SCREEN', id: { not: id } }, data: { status: 'ANSWERED' } });
        // Ekran birdir: axırıncı seçilən görünür.
        await tx.eventPoll.updateMany({ where: { eventId: row.eventId, onScreen: true }, data: { onScreen: false } });
      }
      await tx.eventQuestion.update({ where: { id }, data: { status } });
      if (status === 'HIDDEN') await this.audit.write({ action: 'live.question_hidden', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: row.eventId }, before: { text: row.text } }, tx);
    });
    this.changed(row.event.slug);
  }

  async addPoll(id: string, input: EventPollInput) {
    const event = await this.own(id);
    await this.prisma.eventPoll.create({ data: { ...input, eventId: id } });
    this.changed(event.slug, true);
  }
  private async poll(id: string) {
    const poll = await this.prisma.eventPoll.findUnique({ where: { id }, include: { event: true } });
    if (!poll) throw notFound();
    return poll;
  }
  /** Səs verilmiş sual dəyişsə, səslərin mənası da dəyişərdi. */
  async editPoll(id: string, input: EventPollInput) {
    const poll = await this.poll(id);
    if (!(await this.prisma.eventPoll.updateMany({ where: { id, status: 'DRAFT' }, data: input })).count) throw fail(409, 'POLL_STARTED', 'Səsvermə başlayıb, sualı dəyişmək olmaz');
    this.changed(poll.event.slug, true);
  }
  async setPoll(id: string, status: 'OPEN' | 'CLOSED') {
    const poll = await this.poll(id);
    if (poll.status === 'DRAFT' && status === 'CLOSED') throw fail(409, 'POLL_NOT_STARTED', 'Səsvermə hələ başlamayıb');
    await this.prisma.eventPoll.update({ where: { id }, data: { status } });
    this.changed(poll.event.slug);
  }
  async showPoll(id: string, on: boolean) {
    const poll = await this.poll(id);
    if (on && poll.status === 'DRAFT') throw fail(409, 'POLL_NOT_STARTED', 'Səsvermə hələ başlamayıb');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${poll.eventId}::uuid FOR NO KEY UPDATE`;
      await tx.eventPoll.updateMany({ where: { eventId: poll.eventId }, data: { onScreen: false } });
      await tx.eventPoll.update({ where: { id }, data: { onScreen: on } });
      if (on) await tx.eventQuestion.updateMany({ where: { eventId: poll.eventId, status: 'ON_SCREEN' }, data: { status: 'SHOWN' } });
    });
    this.changed(poll.event.slug);
  }
  async removePoll(id: string) {
    const poll = await this.poll(id);
    await this.prisma.eventPoll.delete({ where: { id } });
    this.changed(poll.event.slug);
  }
}

const COUNT = { _count: { select: { votes: true } } } as const;
const question = (row: QuestionRow, voted: boolean, mine: boolean): LiveQuestion => ({ id: row.id, text: row.text, name: row.name, votes: row._count.votes, voted, mine, status: row.status, at: row.createdAt.toISOString() });
const countVotes = (row: PollRow) => row.options.map((_, option) => row.votes.filter((vote) => vote.option === option).length);
/** Nəticə səs verəndən sonra görünür ki, çoxluğun seçimi təsir etməsin. visitor null: böyük ekran. */
function pollView(row: PollRow, visitor: string | null): LivePollView {
  const mine = row.votes.find((vote) => vote.visitor === visitor)?.option ?? null;
  const counts = visitor === null || mine !== null || row.status === 'CLOSED' ? countVotes(row) : null;
  return { id: row.id, question: row.question, options: row.options.map((option, index) => ({ text: option, votes: counts && counts[index]! })), total: row.votes.length, mine, open: row.status === 'OPEN' };
}
function adminPoll(row: PollRow): AdminPollRow {
  const counts = countVotes(row);
  return { id: row.id, question: row.question, options: row.options.map((option, index) => ({ text: option, votes: counts[index]! })), total: row.votes.length, status: row.status, onScreen: row.onScreen };
}
