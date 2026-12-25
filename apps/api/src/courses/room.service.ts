import { Inject, Injectable } from '@nestjs/common';
import { type BoardChanges, type BoardElement, type ChatMessage, type PersonRef, type PollInput, ROOM_EARLY_MINUTES, ROOM_LATE_MINUTES, type RoomEntry, type RoomGate, type RoomPhase, type RoomPoll, type RoomSettings, type RoomView } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { read } from '../events/json.js';
import type { Lesson, LessonGuest, Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { byName, PERSON } from './gradebook.service.js';
import { type InRoom, LiveKitService, type Rights, whoIs } from './livekit.service.js';
import { MembershipService } from './membership.service.js';

type Tx = Prisma.TransactionClient;
type Seat = { lesson: Lesson; role: 'teacher' | 'student' };
const MINUTE = 60_000;
const BOARD_ITEMS = 3000;
const BOARD_ITEM_BYTES = 200_000;
/** Şəkil və başqa saytın pəncərəsi lövhəyə düşmür. */
const SHAPES = new Set(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame']);

export function roomPhase(lesson: Pick<Lesson, 'startsAt' | 'endsAt' | 'cancelled' | 'roomOpenedAt' | 'roomClosedAt'>, enabled: boolean, now = Date.now()): RoomPhase {
  if (!enabled) return 'off';
  if (lesson.cancelled || lesson.endsAt.getTime() + ROOM_LATE_MINUTES * MINUTE < now) return 'over';
  if (lesson.roomOpenedAt && !lesson.roomClosedAt) return 'open';
  return lesson.startsAt.getTime() - ROOM_EARLY_MINUTES * MINUTE > now ? 'early' : 'ready';
}
const gateOf = (lesson: Lesson, guest: LessonGuest | null | undefined): RoomGate => {
  if (guest?.removedAt) return 'removed';
  if (guest?.admittedAt) return null;
  return lesson.roomLocked ? 'locked' : lesson.roomWaiting ? 'waiting' : null;
};
const placeOf = (lesson: Lesson, guest: LessonGuest | null | undefined) => (guest && guest.room <= lesson.breakouts ? guest.room : 0);

/** Video dərsin otağı. Token və hər əmr qrup üzvlüyündən keçir, brauzerin dediyinə inanılmır. */
@Injectable()
export class RoomService {
  private checkedAt = 0;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(LiveKitService) private readonly video: LiveKitService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  // Hamı üçün

  async view(actor: Actor, id: string): Promise<RoomView> {
    const { lesson, role } = await this.seat(actor, id);
    const teacher = role === 'teacher';
    const [group, me, guests, polls, recording, online] = await Promise.all([
      this.prisma.courseGroup.findUniqueOrThrow({ where: { id: lesson.groupId }, include: { enrollments: { where: { leftAt: null }, include: { student: PERSON } } } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, ...PERSON }),
      this.prisma.lessonGuest.findMany({ where: { lessonId: id } }),
      this.prisma.lessonPoll.findMany({ where: { lessonId: id, hiddenAt: null }, orderBy: { id: 'desc' }, take: 1, include: { votes: true } }),
      this.prisma.recording.findFirst({ where: { lessonId: id, endedAt: null } }),
      teacher ? this.prisma.lessonPresence.findMany({ where: { lessonId: id, leftAt: null }, select: { userId: true } }) : [],
    ]);
    const students = group.enrollments.map((item) => item.student).sort(byName);
    const guestOf = new Map(guests.map((guest) => [guest.studentId, guest]));
    const own = guestOf.get(actor.id);
    const closed = lesson.roomClosedAt !== null;
    const raw = roomPhase(lesson, this.video.enabled);
    const phase = !teacher && closed && raw === 'ready' ? 'over' : group.archivedAt && raw !== 'off' ? 'over' : raw;
    const present = new Set(online.map((item) => item.userId));
    const refused = teacher ? await this.withoutConsent(students.map((student) => student.id)) : recording ? await this.withoutConsent([actor.id]) : new Set<string>();
    const room = teacher ? 0 : placeOf(lesson, own);
    const quiz = lesson.quizId ? await this.prisma.assignment.findUnique({ where: { id: lesson.quizId }, select: { id: true, title: true } }) : null;
    return {
      lesson: { id, topic: lesson.topic, startsAt: lesson.startsAt.toISOString(), endsAt: lesson.endsAt.toISOString(), group: { id: group.id, name: group.name } },
      me,
      role,
      phase,
      gate: teacher ? null : gateOf(lesson, own),
      room,
      breakouts: lesson.breakouts,
      settings: { locked: lesson.roomLocked, waiting: lesson.roomWaiting, studentShare: lesson.studentShare, studentDraw: lesson.studentDraw, board: lesson.boardOpen },
      recording: recording && { startedAt: recording.startedAt.toISOString() },
      listenOnly: !teacher && refused.has(actor.id),
      quiz: quiz && { id: quiz.id, name: quiz.title },
      poll: polls[0] ? pollView(polls[0], actor.id, teacher) : null,
      hands: students.flatMap((student) => { const at = guestOf.get(student.id)?.handAt; return at && (teacher || placeOf(lesson, guestOf.get(student.id)) === room) ? [{ ...student, at: at.toISOString() }] : []; }).sort((a, b) => a.at.localeCompare(b.at)),
      myHand: Boolean(own?.handAt),
      people: teacher ? students.map((student) => { const guest = guestOf.get(student.id); return { ...student, waiting: Boolean(guest?.askedAt) && gateOf(lesson, guest) === 'waiting', removed: Boolean(guest?.removedAt), room: placeOf(lesson, guest), hand: guest?.handAt?.toISOString() ?? null, online: present.has(student.id), noConsent: refused.has(student.id) }; }) : [],
      quizzes: teacher ? (await this.prisma.quiz.findMany({ where: { mode: 'LIVE', endedAt: null, assignment: { groupId: lesson.groupId, publishedAt: { not: null } } }, include: { assignment: { select: { title: true } } }, orderBy: { id: 'desc' }, take: 50 })).map((item): PersonRef => ({ id: item.id, name: item.assignment.title })) : [],
    };
  }

  /** Şagird qapıda dayanırsa, token yerinə səbəb qayıdır. İlk cəhdin vaxtı saxlanır: gözləmə gecikmə sayılmır. */
  async enter(actor: Actor, id: string, device: string, wanted?: number): Promise<RoomEntry> {
    const { lesson, role } = await this.seat(actor, id, true);
    await this.limits.hit('room-token', actor.id, 120, 10);
    const phase = roomPhase(lesson, this.video.enabled);
    const teacher = role === 'teacher';
    const now = new Date();
    if (!teacher && phase === 'ready' && lesson.roomClosedAt) throw this.shut('over');
    if (!teacher && (phase === 'ready' || phase === 'open')) {
      const key = { lessonId_studentId: { lessonId: id, studentId: actor.id } };
      await this.prisma.lessonGuest.createMany({ data: { lessonId: id, studentId: actor.id }, skipDuplicates: true });
      const { count } = await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId: actor.id, askedAt: null }, data: { askedAt: now } });
      const guest = await this.prisma.lessonGuest.findUniqueOrThrow({ where: key });
      const gate = phase === 'ready' ? 'waiting' : gateOf(lesson, guest);
      if (count && gate) this.live.lessonChanged(id);
      if (gate) return { gate };
      if (!guest.admittedAt) await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId: actor.id }, data: { admittedAt: now } });
      const room = placeOf(lesson, guest);
      const person = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, ...PERSON });
      return { gate: null, room, ...(await this.video.token({ ...person, teacher }, device, id, room, await this.rights(lesson, actor.id))) };
    }
    if (phase !== 'open') throw this.shut(phase);
    const room = wanted ?? 0;
    if (room > lesson.breakouts) throw fail(409, 'STALE', 'Bu kiçik qrup artıq bağlanıb');
    const person = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, ...PERSON });
    return { gate: null, room, ...(await this.video.token({ ...person, teacher }, device, id, room, { publish: true, share: true })) };
  }

  async hand(actor: Actor, id: string, up: boolean) {
    await this.inside(actor, id);
    await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId: actor.id, ...(up && { handAt: null }) }, data: { handAt: up ? new Date() : null } });
    this.live.lessonChanged(id);
  }

  async vote(actor: Actor, pollId: string, option: number) {
    const poll = await this.prisma.lessonPoll.findUnique({ where: { id: pollId } });
    if (!poll) throw notFound();
    const { role } = await this.inside(actor, poll.lessonId);
    if (role === 'teacher') throw fail(409, 'NOT_STUDENT', 'Sorğuya yalnız şagirdlər cavab verir');
    if (option >= read<string[]>(poll.options).length) throw fail(400, 'BAD_OPTION', 'Belə variant yoxdur');
    await this.prisma.$transaction(async (tx) => {
      const [open] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "LessonPoll" WHERE "id" = ${pollId}::uuid AND "closedAt" IS NULL FOR SHARE`;
      if (!open) throw fail(409, 'POLL_CLOSED', 'Sorğu bağlanıb');
      await tx.lessonVote.upsert({ where: { pollId_userId: { pollId, userId: actor.id } }, create: { pollId, userId: actor.id, option }, update: { option } });
    });
    this.live.lessonChanged(poll.lessonId);
  }

  async messages(actor: Actor, id: string, room: number, after: number): Promise<ChatMessage[]> {
    const seat = await this.inside(actor, id, room);
    const teachers = new Set((await this.prisma.groupTeacher.findMany({ where: { groupId: seat.lesson.groupId } })).map((item) => item.teacherId));
    const rows = await this.prisma.lessonMessage.findMany({ where: { lessonId: id, room, id: { gt: after } }, orderBy: { id: 'desc' }, take: 200, include: { author: PERSON } });
    return rows.reverse().map((row) => ({ id: row.id, author: row.author.name, mine: row.authorId === actor.id, teacher: teachers.has(row.authorId), text: row.text, at: row.at.toISOString() }));
  }
  async say(actor: Actor, id: string, room: number, text: string) {
    await this.inside(actor, id, room);
    await this.limits.hit('room-chat', actor.id, 60, 1);
    await this.prisma.lessonMessage.create({ data: { lessonId: id, authorId: actor.id, room, text } });
    this.live.lessonChanged(id, ':chat');
  }

  // Lövhə

  async board(actor: Actor, id: string, room: number, after: number): Promise<BoardChanges> {
    await this.inside(actor, id, room);
    const rows = await this.prisma.boardItem.findMany({ where: { lessonId: id, room, revision: { gt: after } }, orderBy: { revision: 'asc' } });
    return { revision: rows.at(-1)?.revision ?? after, elements: rows.map((row) => read<BoardElement>(row.data)) };
  }
  /** İki adam eyni fiquru dəyişəndə böyük versiya qalır, bərabərdirsə kiçik nonce: Excalidraw da belə birləşdirir. */
  async draw(actor: Actor, id: string, room: number, elements: BoardElement[]) {
    const seat = await this.inside(actor, id, room);
    if (seat.role === 'student' && !seat.lesson.studentDraw) throw fail(403, 'BOARD_LOCKED', 'Lövhəyə indi yalnız müəllim yazır');
    await this.limits.hit('room-board', actor.id, 600, 1);
    for (const element of elements) if (!SHAPES.has(element.type) || JSON.stringify(element).length > BOARD_ITEM_BYTES) throw fail(400, 'BAD_SHAPE', 'Bu fiqur lövhəyə əlavə olunmur');
    const changed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Lesson" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const [old, total, last] = await Promise.all([tx.boardItem.findMany({ where: { lessonId: id, room, id: { in: elements.map((item) => item.id) } }, select: { id: true, version: true, nonce: true } }), tx.boardItem.count({ where: { lessonId: id, room } }), tx.boardItem.aggregate({ where: { lessonId: id, room }, _max: { revision: true } })]);
      const known = new Map(old.map((item) => [item.id, item]));
      const fresh = elements.filter((item) => { const was = known.get(item.id); return !was || item.version > was.version || (item.version === was.version && item.versionNonce < was.nonce); });
      if (total + fresh.filter((item) => !known.has(item.id)).length > BOARD_ITEMS) throw fail(409, 'BOARD_FULL', 'Lövhə doludur. Müəllim onu təmizləyə bilər');
      const revision = (last._max.revision ?? 0) + 1;
      for (const element of fresh) {
        const row = { version: element.version, nonce: element.versionNonce, revision, data: { ...element, link: null } as Prisma.InputJsonObject };
        await tx.boardItem.upsert({ where: { lessonId_room_id: { lessonId: id, room, id: element.id } }, create: { lessonId: id, room, id: element.id, ...row }, update: row });
      }
      return fresh.length > 0;
    });
    if (changed) this.live.lessonChanged(id, `:board:${room}`);
  }

  // Müəllim

  async open(actor: Actor, id: string) {
    const lesson = await this.own(actor, id);
    const phase = roomPhase(lesson, this.video.enabled);
    if (phase === 'open') return;
    if (phase !== 'ready') throw this.shut(phase);
    await this.video.ping();
    await this.prisma.lesson.update({ where: { id }, data: { roomOpenedAt: lesson.roomOpenedAt ?? new Date(), roomClosedAt: null } });
    this.live.lessonChanged(id);
  }
  async close(actor: Actor, id: string) {
    await this.own(actor, id);
    await this.shutDown(id);
  }
  private async shutDown(id: string) {
    const now = new Date();
    const { count } = await this.prisma.lesson.updateMany({ where: { id, roomOpenedAt: { not: null }, roomClosedAt: null }, data: { roomClosedAt: now, breakouts: 0, quizId: null, boardOpen: false } });
    if (!count) return;
    await this.prisma.$transaction([
      this.prisma.lessonPresence.updateMany({ where: { lessonId: id, leftAt: null }, data: { leftAt: now } }),
      this.prisma.lessonGuest.updateMany({ where: { lessonId: id }, data: { handAt: null, room: 0 } }),
      this.prisma.lessonPoll.updateMany({ where: { lessonId: id, hiddenAt: null }, data: { closedAt: now, hiddenAt: now } }),
    ]);
    this.live.lessonChanged(id);
    await this.video.closeRooms(id);
  }

  async settings(actor: Actor, id: string, settings: RoomSettings) {
    const old = await this.running(actor, id);
    await this.prisma.lesson.update({ where: { id }, data: { roomLocked: settings.locked, roomWaiting: settings.waiting, studentShare: settings.studentShare, studentDraw: settings.studentDraw, boardOpen: settings.board } });
    this.live.lessonChanged(id);
    if (old.studentShare !== settings.studentShare) await this.refreshRights(id);
  }

  async admit(actor: Actor, id: string, studentId: string) {
    const lesson = await this.running(actor, id);
    await this.enrolled(lesson, studentId);
    await this.prisma.lessonGuest.upsert({ where: { lessonId_studentId: { lessonId: id, studentId } }, create: { lessonId: id, studentId, admittedAt: new Date() }, update: { admittedAt: new Date(), removedAt: null } });
    this.live.lessonChanged(id);
  }
  async removePerson(actor: Actor, id: string, studentId: string) {
    const lesson = await this.running(actor, id);
    const { name } = await this.enrolled(lesson, studentId);
    await this.prisma.$transaction(async (tx) => {
      await tx.lessonGuest.upsert({ where: { lessonId_studentId: { lessonId: id, studentId } }, create: { lessonId: id, studentId, removedAt: new Date() }, update: { removedAt: new Date(), admittedAt: null, handAt: null } });
      await this.audit.write({ action: 'room.removed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: lesson.groupId }, after: { at: lesson.startsAt.toISOString(), name } }, tx);
    });
    this.live.lessonChanged(id);
    for (const person of (await this.video.people(id)).filter((item) => item.userId === studentId)) await this.video.remove(person);
  }
  /** Səssiz edilən şagird mikrofonu özü yenidən aça bilər. */
  async mute(actor: Actor, id: string, studentId: string | null) {
    const lesson = await this.running(actor, id);
    const teachers = new Set((await this.prisma.groupTeacher.findMany({ where: { groupId: lesson.groupId } })).map((item) => item.teacherId));
    await Promise.all((await this.video.people(id)).filter((person) => (studentId ? person.userId === studentId : !teachers.has(person.userId))).map((person) => this.video.mute(person)));
  }
  async lowerHand(actor: Actor, id: string, studentId: string) {
    await this.running(actor, id);
    await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId }, data: { handAt: null } });
    this.live.lessonChanged(id);
  }

  /** Boş siyahı hamını geri çağırır. Siyahıda olmayan şagird ümumi otaqda qalır. */
  async breakouts(actor: Actor, id: string, rooms: string[][]) {
    const lesson = await this.running(actor, id);
    const people = rooms.flat();
    if (people.length !== (await this.prisma.enrollment.count({ where: { groupId: lesson.groupId, leftAt: null, studentId: { in: people } } }))) throw fail(409, 'STALE', 'Şagirdlərdən biri qrupdan çıxıb. Səhifəni yenilə');
    await this.prisma.$transaction(async (tx) => {
      await tx.lesson.update({ where: { id }, data: { breakouts: rooms.length } });
      await tx.lessonGuest.updateMany({ where: { lessonId: id }, data: { room: 0 } });
      for (const [index, studentIds] of rooms.entries()) for (const studentId of studentIds) await tx.lessonGuest.upsert({ where: { lessonId_studentId: { lessonId: id, studentId } }, create: { lessonId: id, studentId, room: index + 1 }, update: { room: index + 1 } });
    });
    this.live.lessonChanged(id);
    // Köhnə kiçik qruplar bağlanır: səhifəsi siqnalı almayan şagird də yeni yerinə qoşulur.
    await this.video.closeRooms(id, rooms.length + 1);
  }

  async setQuiz(actor: Actor, id: string, quizId: string | null) {
    const lesson = await this.running(actor, id);
    if (quizId && !(await this.prisma.quiz.count({ where: { id: quizId, mode: 'LIVE', endedAt: null, assignment: { groupId: lesson.groupId, publishedAt: { not: null } } } }))) throw fail(409, 'STALE', 'Bu quiz artıq bitib və ya qrupa göndərilməyib');
    await this.prisma.lesson.update({ where: { id }, data: { quizId } });
    this.live.lessonChanged(id);
  }

  async ask(actor: Actor, id: string, input: PollInput) {
    await this.running(actor, id);
    const now = new Date();
    await this.prisma.$transaction([this.prisma.lessonPoll.updateMany({ where: { lessonId: id, hiddenAt: null }, data: { closedAt: now, hiddenAt: now } }), this.prisma.lessonPoll.create({ data: { lessonId: id, question: input.question, options: input.options } })]);
    this.live.lessonChanged(id);
  }
  /** Birinci dəfə bağlayır və nəticəni göstərir, ikinci dəfə ekrandan götürür. */
  async endPoll(actor: Actor, pollId: string) {
    const poll = await this.prisma.lessonPoll.findUnique({ where: { id: pollId } });
    if (!poll) throw notFound();
    await this.own(actor, poll.lessonId);
    await this.prisma.lessonPoll.update({ where: { id: pollId }, data: poll.closedAt ? { hiddenAt: new Date() } : { closedAt: new Date() } });
    this.live.lessonChanged(poll.lessonId);
  }

  // Video serverdən gələn xəbər və dəqiqəlik yoxlama

  async receive(body: Buffer, authorization: string) {
    const event = await this.video.webhook(body, authorization);
    const person = event.room && event.participant ? whoIs(event.room.name, event.participant) : null;
    if (!person) return;
    const at = new Date(Number(event.createdAt) * 1000 || Date.now());
    if (event.event === 'participant_joined') await this.joined(person);
    if (event.event === 'participant_left') {
      // Xəbərlər tərsinə gələ bilər: çıxış girişdən əvvəl gəlsə də, aralıq itmir.
      if (!(await this.prisma.lessonPresence.updateMany({ where: { sid: person.sid, leftAt: null }, data: { leftAt: at } })).count) await this.note(person, at);
      this.live.lessonChanged(person.lessonId);
    }
  }
  private async joined(person: InRoom) {
    if (!(await this.allowed(person))) return this.video.remove(person);
    await this.note(person);
    this.live.lessonChanged(person.lessonId);
  }
  private async note(person: InRoom, leftAt: Date | null = null) {
    if (!(await this.prisma.lesson.count({ where: { id: person.lessonId } })) || !(await this.prisma.user.count({ where: { id: person.userId } }))) return;
    await this.prisma.lessonPresence.upsert({ where: { sid: person.sid }, create: { sid: person.sid, lessonId: person.lessonId, userId: person.userId, room: person.room, joinedAt: person.joinedAt, seenAt: person.joinedAt, leftAt }, update: {} });
  }
  /** Token bir dəqiqə yaşayır. Bu arada şagird çıxarılıbsa və ya otaq bağlanıbsa, qoşulan kimi çıxarılır. */
  private async allowed(person: InRoom) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: person.lessonId } });
    if (!lesson || roomPhase(lesson, true) !== 'open' || person.room > lesson.breakouts) return false;
    if (await this.prisma.groupTeacher.count({ where: { groupId: lesson.groupId, teacherId: person.userId } })) return true;
    const guest = await this.prisma.lessonGuest.findUnique({ where: { lessonId_studentId: { lessonId: lesson.id, studentId: person.userId } } });
    return placeOf(lesson, guest) === person.room && gateOf(lesson, guest) === null && (await this.prisma.enrollment.count({ where: { groupId: lesson.groupId, studentId: person.userId, leftAt: null } })) > 0;
  }

  /** Webhook çatmaya bilər: dəqiqədə bir dəfə qeydlər otaqdakı real siyahı ilə tutuşdurulur. */
  async reconcile(force = false) {
    if (!this.video.enabled || (!force && Date.now() - this.checkedAt < MINUTE - 5000)) return;
    this.checkedAt = Date.now();
    const late = await this.prisma.lesson.findMany({ where: { roomOpenedAt: { not: null }, roomClosedAt: null, endsAt: { lt: new Date(Date.now() - ROOM_LATE_MINUTES * MINUTE) } }, select: { id: true } });
    for (const { id } of late) await this.shutDown(id);
    const open = await this.prisma.lessonPresence.findMany({ where: { leftAt: null } });
    if (!open.length && !(await this.prisma.lesson.count({ where: { roomOpenedAt: { not: null }, roomClosedAt: null } }))) return;
    const now = new Date();
    const people = await this.video.people();
    for (const person of people) {
      if (await this.allowed(person)) {
        await this.note(person);
        await this.prisma.lessonPresence.updateMany({ where: { sid: person.sid }, data: { seenAt: now, leftAt: null } });
      } else await this.video.remove(person);
    }
    const seen = new Set(people.map((person) => person.sid));
    for (const row of open.filter((item) => !seen.has(item.sid))) await this.prisma.lessonPresence.updateMany({ where: { sid: row.sid, leftAt: null }, data: { leftAt: row.seenAt } });
    for (const id of new Set([...open.filter((item) => !seen.has(item.sid)), ...people].map((item) => item.lessonId))) this.live.lessonChanged(id);
  }

  // Yazı və razılıq

  /** Valideyni olan şagird yazıya yalnız valideyn razılıq verəndə düşür. */
  async withoutConsent(studentIds: string[]): Promise<Set<string>> {
    const rows = await this.prisma.user.findMany({ where: { id: { in: studentIds }, OR: [{ consent: { allowed: false } }, { consent: null, parents: { some: {} } }] }, select: { id: true } });
    return new Set(rows.map((row) => row.id));
  }
  private async rights(lesson: Lesson, studentId: string): Promise<Rights> {
    const recording = await this.prisma.recording.count({ where: { lessonId: lesson.id, endedAt: null } });
    return { publish: !recording || !(await this.withoutConsent([studentId])).has(studentId), share: lesson.studentShare };
  }
  /** Yazı başlayanda və ya qayda dəyişəndə içəridəkilərin icazəsi də yenilənir. */
  async refreshRights(id: string) {
    const lesson = await this.prisma.lesson.findUniqueOrThrow({ where: { id } });
    const teachers = new Set((await this.prisma.groupTeacher.findMany({ where: { groupId: lesson.groupId } })).map((item) => item.teacherId));
    for (const person of await this.video.people(id)) if (!teachers.has(person.userId)) await this.video.allow(person, await this.rights(lesson, person.userId));
  }

  // Yoxlamalar

  /** Açıq otaqda dərs keçirən müəllim. */
  async running(actor: Actor, id: string) {
    const lesson = await this.own(actor, id);
    const phase = roomPhase(lesson, this.video.enabled);
    if (phase !== 'open') throw this.shut(phase);
    return lesson;
  }
  private async own(actor: Actor, id: string) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw notFound();
    await this.members.teacher(actor, lesson.groupId, true);
    return lesson;
  }
  private async seat(actor: Actor, id: string, write = false): Promise<Seat> {
    const lesson = await this.prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw notFound();
    return { lesson, role: (await this.members.member(actor, lesson.groupId, write)).role };
  }
  /** Yazışma, lövhə, əl və sorğu yalnız otağa buraxılana açıqdır, şagirdə yalnız öz kiçik qrupunda. */
  private async inside(actor: Actor, id: string, room?: number): Promise<Seat> {
    const seat = await this.seat(actor, id, true);
    const phase = roomPhase(seat.lesson, this.video.enabled);
    if (phase !== 'open') throw this.shut(phase);
    if (seat.role === 'student') {
      const guest = await this.prisma.lessonGuest.findUnique({ where: { lessonId_studentId: { lessonId: id, studentId: actor.id } } });
      if (!guest?.admittedAt || guest.removedAt || (room !== undefined && room !== placeOf(seat.lesson, guest))) throw fail(403, 'NOT_INSIDE', 'Bu otağa qoşulmamısan');
    } else if (room !== undefined && room > seat.lesson.breakouts) throw fail(409, 'STALE', 'Bu kiçik qrup artıq bağlanıb');
    return seat;
  }
  private async enrolled(lesson: Lesson, studentId: string, tx: Tx = this.prisma) {
    const row = await tx.enrollment.findFirst({ where: { groupId: lesson.groupId, studentId, leftAt: null }, include: { student: PERSON } });
    if (!row) throw notFound();
    return row.student;
  }
  private shut(phase: RoomPhase) {
    if (phase === 'off') return fail(503, 'VIDEO_OFF', 'Video server qoşulmayıb');
    if (phase === 'early') return fail(409, 'ROOM_EARLY', `Otaq dərsə ${ROOM_EARLY_MINUTES} dəqiqə qalmış açılır`);
    return fail(409, 'ROOM_CLOSED', phase === 'over' ? 'Dərs bitib' : 'Müəllim otağı hələ açmayıb');
  }
}

/** Şagird sayları yalnız səs verəndən sonra görür. Kimin nə seçdiyi heç kimə görünmür. */
function pollView(poll: Prisma.LessonPollGetPayload<{ include: { votes: true } }>, userId: string, teacher: boolean): RoomPoll {
  const mine = poll.votes.find((vote) => vote.userId === userId)?.option ?? null;
  const shown = teacher || poll.closedAt !== null || mine !== null;
  return { id: poll.id, question: poll.question, options: read<string[]>(poll.options).map((text, index) => ({ text, votes: shown ? poll.votes.filter((vote) => vote.option === index).length : null })), total: poll.votes.length, mine, closed: poll.closedAt !== null };
}
