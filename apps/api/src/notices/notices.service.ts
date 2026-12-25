import { Inject, Injectable } from '@nestjs/common';
import { type BroadcastInput, type BroadcastPage, type NoticeKind, type NoticePage, type NoticePrefs, showScore, TIME_ZONE } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { GradebookService } from '../courses/gradebook.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { clock } from '../tickets/pdf.js';
import { notify, parentsOf } from './notify.js';

const PAGE_SIZE = 30;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const EVERY = MINUTE;
const ROLE_LABEL = { STUDENT: 'Bütün şagirdlər', PARENT: 'Bütün valideynlər', TEACHER: 'Bütün müəllimlər' } as const;
const date = (at: Date) => new Intl.DateTimeFormat('az', { timeZone: TIME_ZONE, day: 'numeric', month: 'long' }).format(at);
const moment = (at: Date) => `${date(at)}, ${clock(at)}`;
/** Bakıda yay vaxtı yoxdur. */
const baku = (now: Date) => new Date(now.getTime() + 4 * HOUR);
const workLink = (id: string, quiz: boolean) => `/sagird/${quiz ? 'quiz' : 'tapsiriq'}/${id}`;
const ACTIVE = { enrollments: { where: { leftAt: null, student: { blockedAt: null } }, select: { studentId: true } } } as const;

/** Xəbərdarlıqlar. Hər xəbərin açarı var: iş neçə dəfə işləsə də, adam onu bir dəfə alır. */
@Injectable()
export class NoticesService {
  private checkedAt = 0;
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // Öz bildirişləri

  async list(actor: Actor, page: number): Promise<NoticePage> {
    const where = { userId: actor.id };
    const [rows, total, unread] = await Promise.all([this.prisma.notification.findMany({ where, orderBy: { id: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }), this.prisma.notification.count({ where }), this.unread(actor)]);
    return { items: rows.map((row) => ({ id: row.id, kind: row.kind as NoticeKind, title: row.title, text: row.text, href: row.href, read: row.readAt !== null, at: row.createdAt.toISOString() })), unread, total, page, pageSize: PAGE_SIZE };
  }
  unread(actor: Actor) {
    return this.prisma.notification.count({ where: { userId: actor.id, readAt: null } });
  }
  async read(actor: Actor, id?: string) {
    const { count } = await this.prisma.notification.updateMany({ where: { userId: actor.id, id, readAt: null }, data: { readAt: new Date() } });
    if (id && !count && !(await this.prisma.notification.count({ where: { id, userId: actor.id } }))) throw notFound();
  }
  async prefs(actor: Actor): Promise<NoticePrefs> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    return { mail: user.mailNotices, weekly: user.mailWeekly };
  }
  async setPrefs(actor: Actor, { mail, weekly }: NoticePrefs) {
    await this.prisma.user.update({ where: { id: actor.id }, data: { mailNotices: mail, mailWeekly: weekly } });
  }

  // Toplu elan

  async broadcasts(): Promise<BroadcastPage> {
    const [rows, groups] = await Promise.all([this.prisma.broadcast.findMany({ orderBy: { id: 'desc' }, take: 50 }), this.prisma.courseGroup.findMany({ where: { archivedAt: null }, include: { course: true }, orderBy: [{ course: { name: 'asc' } }, { name: 'asc' }] })]);
    const read = new Map((await this.prisma.notification.groupBy({ by: ['key'], where: { key: { in: rows.map((row) => `broadcast:${row.id}`) }, readAt: { not: null } }, _count: true })).map((row) => [row.key, row._count]));
    return {
      items: rows.map(({ createdAt, ...row }) => ({ id: row.id, title: row.title, text: row.text, label: row.label, people: row.people, mail: row.mail, author: row.author, read: read.get(`broadcast:${row.id}`) ?? 0, createdAt: createdAt.toISOString() })),
      groups: groups.map((group) => ({ id: group.id, name: `${group.course.name}, ${group.name}` })),
    };
  }
  async broadcast(actor: Actor, input: BroadcastInput) {
    const { audience } = input;
    let label: string;
    let people: string[];
    if ('role' in audience) {
      label = ROLE_LABEL[audience.role];
      people = (await this.prisma.user.findMany({ where: { blockedAt: null, roles: { some: { roleKey: audience.role } } }, select: { id: true } })).map((row) => row.id);
    } else {
      const group = await this.prisma.courseGroup.findUnique({ where: { id: audience.groupId }, include: { course: true, ...ACTIVE } });
      if (!group) throw notFound();
      label = `${group.course.name}, ${group.name}${audience.parents ? ' və valideynlər' : ''}`;
      people = group.enrollments.map((item) => item.studentId);
      if (audience.parents) people.push(...(await this.prisma.parentStudent.findMany({ where: { studentId: { in: people } }, select: { parentId: true } })).map((row) => row.parentId));
    }
    if (!people.length) throw fail(409, 'NO_PEOPLE', 'Bu seçimdə heç kim yoxdur');
    return this.prisma.$transaction(
      async (tx) => {
        const row = await tx.broadcast.create({ data: { title: input.title, text: input.text, audience, label, people: 0, mail: input.mail, author: actor.name } });
        const count = await notify(tx, people, { kind: 'broadcast', key: `broadcast:${row.id}`, title: input.title, text: input.text, href: '', mail: input.mail });
        await tx.broadcast.update({ where: { id: row.id }, data: { people: count } });
        await this.audit.write({ action: 'notice.sent', actorId: actor.id, ip: actor.ip, target: { type: 'broadcast', id: row.id }, after: { name: input.title, to: label, people: count } }, tx);
        return { people: count };
      },
      { timeout: 30_000 },
    );
  }

  // Fon işi

  async sweep(now = new Date(), force = false) {
    if (!force && now.getTime() - this.checkedAt < EVERY) return;
    this.checkedAt = now.getTime();
    await this.absences(now);
    await this.works(now);
    await this.grades(now);
    await this.weekly(now);
    await this.prisma.notification.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 365 * DAY) } } });
  }

  /** Dərs bitəndən yarım saat sonra: müəllim bu arada səhvi düzəldə bilsin. */
  private async absences(now: Date) {
    const rows = await this.prisma.attendance.findMany({
      where: { status: 'ABSENT', updatedAt: { lt: new Date(now.getTime() - 10 * MINUTE) }, lesson: { cancelled: false, endsAt: { gt: new Date(now.getTime() - 3 * DAY), lt: new Date(now.getTime() - 30 * MINUTE) } }, student: { parents: { some: {} } } },
      include: { student: true, lesson: { include: { group: { include: { course: true } } } } },
    });
    for (const { student, lesson } of rows) {
      const parents = await parentsOf(this.prisma, student.id);
      await notify(this.prisma, parents, { kind: 'absent', key: `absent:${lesson.id}:${student.id}`, title: `${student.name} dərsdə olmayıb`, text: `${lesson.group.course.name}, ${moment(lesson.startsAt)}. Səbəbi varsa, müəllimə yazmağı xatırlat.`, href: `/valideyn/ovlad/${student.id}` });
    }
  }

  private async works(now: Date) {
    const works = await this.prisma.assignment.findMany({
      where: { publishedAt: { not: null }, group: { archivedAt: null }, OR: [{ publishedAt: { gt: new Date(now.getTime() - 2 * DAY) } }, { dueAt: { gt: now, lt: new Date(now.getTime() + DAY) } }, { quiz: { opensAt: { gt: now, lt: new Date(now.getTime() + DAY) } } }] },
      include: { quiz: true, submissions: { select: { studentId: true, submittedAt: true, percent: true, excused: true } }, group: { include: { course: true, ...ACTIVE } } },
    });
    for (const work of works) {
      const students = work.group.enrollments.map((item) => item.studentId);
      const { quiz } = work;
      const base = { href: workLink(work.id, quiz !== null) };
      const course = work.group.course.name;
      // LIVE quizdə dueAt planlanan başlama vaxtıdır.
      const start = quiz && quiz.mode !== 'FREE' && !quiz.liveAt ? (quiz.opensAt ?? (quiz.mode === 'LIVE' ? work.dueAt : null)) : null;
      if (work.publishedAt! > new Date(now.getTime() - 2 * DAY) && work.dueAt > now) {
        await notify(this.prisma, students, { ...base, kind: quiz ? 'quiz' : 'work', key: `work:${work.id}`, title: `${quiz ? 'Yeni quiz' : 'Yeni tapşırıq'}: ${work.title}`, text: `${course}. ${start ? `Başlayır: ${moment(start)}` : `Son tarix: ${moment(work.dueAt)}`}` });
      }
      const wait = start ? start.getTime() - now.getTime() : 0;
      if (start && wait > 0 && wait <= DAY) {
        const soon = wait <= HOUR;
        // Sabahkı xəbər yalnız əvvəldən elan olunubsa mənalıdır, yoxsa "yeni quiz" ilə eyni anda gedər.
        if (soon || (wait > 2 * HOUR && work.publishedAt! < new Date(now.getTime() - 6 * HOUR))) await notify(this.prisma, students, { ...base, kind: 'quiz', key: `quiz:${soon ? 1 : 24}:${work.id}:${start.getTime()}`, title: `${work.title}: ${soon ? 'bir saatdan az qalıb' : 'sabah'}`, text: `${course}. Başlayır: ${moment(start)}` });
      }
      if (!start && work.online && work.dueAt > now && work.dueAt.getTime() - now.getTime() <= DAY && work.publishedAt! < new Date(now.getTime() - 6 * HOUR)) {
        const done = new Set(work.submissions.filter((item) => item.submittedAt || item.percent !== null || item.excused).map((item) => item.studentId));
        await notify(this.prisma, students.filter((id) => !done.has(id)), { ...base, kind: 'due', key: `due:${work.id}:${work.dueAt.getTime()}`, title: `Vaxt bitir: ${work.title}`, text: `${course}. Son tarix: ${moment(work.dueAt)}` });
      }
    }
  }

  private async grades(now: Date) {
    const rows = await this.prisma.submission.findMany({ where: { percent: { not: null }, gradedAt: { gt: new Date(now.getTime() - 2 * DAY), lt: new Date(now.getTime() - 5 * MINUTE) }, assignment: { publishedAt: { not: null }, OR: [{ quiz: null }, { quiz: { mode: { not: 'LIVE' } }, dueAt: { lt: now } }, { quiz: { endedAt: { not: null } } }] } }, include: { assignment: { include: { quiz: true, group: { include: { course: true } } } } } });
    for (const { id, studentId, assignment } of rows) await notify(this.prisma, [studentId], { kind: 'grade', key: `grade:${id}`, title: `Qiymət hazırdır: ${assignment.title}`, text: assignment.group.course.name, href: workLink(assignment.id, assignment.quiz !== null) });
  }

  /** Bir işi bir həftədə bir dəfə götürür: iki server eyni anda baxsa da. */
  private async claim(key: string) {
    return (await this.prisma.setting.createMany({ data: { key, value: true }, skipDuplicates: true })).count > 0;
  }
  private async weekly(now: Date) {
    const local = baku(now);
    const [weekday, hour] = [local.getUTCDay(), local.getUTCHours()];
    const week = local.toISOString().slice(0, 10);
    if (weekday === 1 && hour >= 9 && (await this.claim(`job:risk:${week}`))) {
      const groups = await this.prisma.courseGroup.findMany({ where: { archivedAt: null, endsOn: { gte: now } }, include: { course: true, teachers: true } });
      for (const group of groups) {
        const list = this.gradebook.attention(await this.gradebook.load(group.id));
        if (list.length) await notify(this.prisma, group.teachers.map((item) => item.teacherId), { kind: 'risk', key: `risk:${group.id}:${week}`, title: `Diqqət lazımdır: ${group.course.name}, ${group.name}`, text: list.map((item) => item.student.name).join(', '), href: '/muellim' });
      }
    }
    if (weekday === 0 && hour >= 18 && (await this.claim(`job:weekly:${week}`))) {
      const parents = await this.prisma.user.findMany({ where: { blockedAt: null, passwordHash: { not: null }, mailWeekly: true, children: { some: { student: { enrollments: { some: { leftAt: null, group: { archivedAt: null } } } } } } }, select: { id: true } });
      await this.prisma.mailJob.createMany({ data: parents.map(({ id }) => ({ kind: 'weekly', data: { parentId: id, until: now.toISOString() } })) });
    }
  }

  /** Valideynə həftənin xülasəsi: ortalama, qayıblar, yeni qiymətlər, verilməmiş və qarşıdakı işlər. */
  async weeklyLetter(parentId: string, until: Date) {
    const parent = await this.prisma.user.findUnique({ where: { id: parentId }, include: { children: { include: { student: { include: { enrollments: { where: { leftAt: null, group: { archivedAt: null } } } } } } } } });
    if (!parent || parent.blockedAt || !parent.mailWeekly) return null;
    const from = new Date(until.getTime() - 7 * DAY);
    const parts: string[] = [];
    for (const { student } of parent.children) {
      for (const { groupId } of student.enrollments) {
        const { group, policy, students } = await this.gradebook.load(groupId, until);
        const own = students.find((item) => item.student.id === student.id);
        if (!own) continue;
        const score = (percent: number) => showScore(percent, policy.scale);
        const lessons = own.attendance.filter(({ lesson }) => lesson.startsAt >= from);
        const graded = own.works.filter(({ submission, cell }) => cell.state === 'graded' && submission?.gradedAt && submission.gradedAt >= from && submission.gradedAt <= until);
        const missing = own.works.filter(({ cell }) => cell.state === 'missing');
        const next = own.works.filter(({ work, cell }) => cell.state === 'open' && work.dueAt.getTime() < until.getTime() + 7 * DAY);
        parts.push(
          [
            `${student.name}: ${group.course.name}`,
            own.average === null ? '' : `Ortalama: ${score(own.average)}`,
            lessons.length ? `Dərslər: ${lessons.length}, qayıb: ${lessons.filter(({ status }) => status === 'ABSENT').length}` : 'Bu həftə davamiyyət yazılmayıb',
            ...graded.map(({ work, cell }) => `Qiymət: ${work.title}, ${score(cell.percent!)}`),
            missing.length ? `Verilməyib: ${missing.map(({ work }) => work.title).join(', ')}` : '',
            ...next.map(({ work }) => `Qarşıda: ${work.title}, ${moment(work.dueAt)}`),
          ].filter(Boolean).join('\n'),
        );
      }
    }
    return parts.length ? { to: parent.email, name: parent.name, text: parts.join('\n\n') } : null;
  }
}

