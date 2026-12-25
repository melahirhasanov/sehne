import { Inject, Injectable } from '@nestjs/common';
import { type AbsenceReason, type GradePolicy, type LessonHistory, type MissedLesson, type PersonRef, QR_STEP_SECONDS, type QrScanResult, type QrView, ROOM_EARLY_MINUTES, type RosterRow, type StudentLesson } from '@sehne/shared';
import { toString as qrSvg } from 'qrcode';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { read } from '../events/json.js';
import type { AttendanceStatus, Lesson, LessonGuest } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hmac, same } from '../tickets/codes.js';
import { judgeScan, suggest } from './attendance.js';
import { byName, PERSON } from './gradebook.service.js';
import { LessonsService } from './lessons.service.js';
import { LiveKitService } from './livekit.service.js';
import { MembershipService } from './membership.service.js';
import { recordingRow } from './recordings.service.js';
import { RoomService, roomPhase } from './room.service.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
const STEP = QR_STEP_SECONDS * 1000;
const EXPLAIN_DAYS = 14;

const reasonOf = (guest: LessonGuest | null | undefined): AbsenceReason | null => (guest?.reason ? { text: guest.reason, at: guest.reasonAt!.toISOString(), state: guest.reasonOk === null ? 'NEW' : guest.reasonOk ? 'ACCEPTED' : 'DECLINED' } : null);

/** Davamiyyətin avtomatik hissəsi: otaqdan və QR-dan gələn təklif, qayıb səbəbi. Son sözü həmişə müəllim deyir. */
@Injectable()
export class AttendanceService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(LessonsService) private readonly lessons: LessonsService,
    @Inject(LiveKitService) private readonly video: LiveKitService,
    @Inject(RoomService) private readonly rooms: RoomService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Müəllimin dərs səhifəsi: siyahı, təkliflər, səbəblər, yazılar və kim nəyi dəyişib. */
  async lesson(actor: Actor, id: string) {
    const detail = await this.lessons.detail(actor, id);
    const [lesson, guests, presence, recordings, changes] = await Promise.all([
      this.prisma.lesson.findUniqueOrThrow({ where: { id }, include: { group: true } }),
      this.prisma.lessonGuest.findMany({ where: { lessonId: id } }),
      this.prisma.lessonPresence.findMany({ where: { lessonId: id } }),
      this.prisma.recording.findMany({ where: { lessonId: id }, orderBy: { id: 'asc' } }),
      this.prisma.attendanceChange.findMany({ where: { lessonId: id }, orderBy: { id: 'desc' }, take: 100, include: { student: PERSON, by: PERSON } }),
    ]);
    const rules = read<GradePolicy>(lesson.group.policy).presence;
    const now = Date.now();
    return {
      ...detail,
      phase: detail.archived ? ('over' as const) : roomPhase(lesson, this.video.enabled, now),
      recordings: recordings.map(recordingRow),
      roster: detail.roster.map((student): RosterRow => {
        const guest = guests.find((item) => item.studentId === student.id);
        return { ...student, reason: reasonOf(guest), ...suggest(lesson, guest, presence.filter((item) => item.userId === student.id), rules, now) };
      }),
      history: changes.map((item): LessonHistory => ({ at: item.at.toISOString(), by: item.by?.name ?? '', name: item.student.name, from: item.from, to: item.to })),
    };
  }

  async student(actor: Actor, id: string): Promise<StudentLesson> {
    const lesson = await this.prisma.lesson.findUnique({ where: { id }, include: { group: true, recordings: { where: { endedAt: { not: null } }, orderBy: { id: 'asc' } }, guests: { where: { studentId: actor.id } } } });
    if (!lesson) throw notFound();
    await this.members.student(actor, lesson.groupId);
    const { row, materials } = await this.lessons.forStudent(id, actor.id);
    const phase = roomPhase(lesson, this.video.enabled);
    const archived = lesson.group.archivedAt !== null;
    const guest = lesson.guests[0];
    return { ...row, group: { id: lesson.group.id, name: lesson.group.name }, archived, phase: archived || (lesson.roomClosedAt && phase === 'ready') ? 'over' : phase, materials, recordings: lesson.recordings.map(recordingRow), reason: reasonOf(guest), canExplain: !archived && this.canExplain(lesson, guest, row.attendance) };
  }

  async missed(studentId: string): Promise<MissedLesson[]> {
    const rows = await this.prisma.lesson.findMany({
      where: { startsAt: { gt: new Date(Date.now() - EXPLAIN_DAYS * DAY) }, attendance: { some: { studentId, status: { in: ['ABSENT', 'EXCUSED'] } } }, group: { archivedAt: null, enrollments: { some: { studentId, leftAt: null } } }, OR: [{ materials: { some: {} } }, { recordings: { some: { endedAt: { not: null } } } }] },
      include: { group: PERSON, _count: { select: { materials: true, recordings: { where: { endedAt: { not: null } } } } } },
      orderBy: { startsAt: 'desc' },
      take: 5,
    });
    return rows.map((row) => ({ id: row.id, startsAt: row.startsAt.toISOString(), topic: row.topic, group: row.group, materials: row._count.materials, recordings: row._count.recordings }));
  }

  // QR

  async qr(actor: Actor, id: string): Promise<QrView> {
    const lesson = await this.prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw notFound();
    await this.members.teacher(actor, lesson.groupId, true);
    this.scannable(lesson);
    const now = Date.now();
    await this.prisma.lesson.updateMany({ where: { id, qrAt: null }, data: { qrAt: new Date(now) } });
    const step = Math.floor(now / STEP);
    const url = `${this.env.WEB_ORIGIN}/sagird/qeyd?kod=${id}.${step}.${this.sign(id, step).toString('base64url')}`;
    const students = await this.prisma.enrollment.findMany({ where: { groupId: lesson.groupId, leftAt: null }, include: { student: { select: { id: true, name: true, lessonGuests: { where: { lessonId: id, scannedAt: { not: null } } } } } } });
    const scanned = students.filter((item) => item.student.lessonGuests.length).map((item): PersonRef => ({ id: item.student.id, name: item.student.name })).sort(byName);
    return { url, svg: await qrSvg(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'L' }), seconds: Math.ceil((STEP - (now % STEP)) / 1000), scanned, total: students.length };
  }

  /** Kod 15 saniyədən bir dəyişir. Əvvəlki kod da bir addım keçir ki, oxunan an dəyişən kod şagirdi qaytarmasın. */
  async scan(actor: Actor, code: string): Promise<QrScanResult> {
    await this.limits.hit('attendance-scan', actor.id, 30, 10);
    const [id = '', step = '', signature = ''] = code.split('.');
    if (!/^[0-9a-f-]{36}$/.test(id) || !same(this.sign(id, Number(step)), Buffer.from(signature, 'base64url'))) throw fail(400, 'BAD_CODE', 'Bu, dərsin QR kodu deyil');
    const now = Date.now();
    const age = Math.floor(now / STEP) - Number(step);
    if (age < 0 || age > 1) throw fail(410, 'CODE_EXPIRED', 'Kod artıq dəyişib. Ekrandakı təzə kodu oxut');
    const lesson = await this.prisma.lesson.findUnique({ where: { id }, include: { group: true } });
    if (!lesson) throw notFound();
    await this.members.student(actor, lesson.groupId, true);
    this.scannable(lesson);
    const key = { lessonId_studentId: { lessonId: id, studentId: actor.id } };
    await this.prisma.lessonGuest.createMany({ data: { lessonId: id, studentId: actor.id }, skipDuplicates: true });
    await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId: actor.id, scannedAt: null }, data: { scannedAt: new Date(now) } });
    const guest = await this.prisma.lessonGuest.findUniqueOrThrow({ where: key });
    this.live.lessonChanged(id);
    return { lesson: { id, topic: lesson.topic, startsAt: lesson.startsAt.toISOString() }, status: judgeScan(guest.scannedAt!.getTime(), lesson.startsAt.getTime(), read<GradePolicy>(lesson.group.policy).presence) };
  }
  private scannable(lesson: Lesson) {
    if (lesson.cancelled) throw fail(409, 'LESSON_CANCELLED', 'Dərs ləğv olunub, davamiyyət yazılmır');
    if (lesson.startsAt.getTime() - ROOM_EARLY_MINUTES * MINUTE > Date.now()) throw fail(409, 'LESSON_LATER', `QR kod dərsə ${ROOM_EARLY_MINUTES} dəqiqə qalmış açılır`);
    if (lesson.endsAt.getTime() <= Date.now()) throw fail(409, 'LESSON_OVER', 'Dərs bitib. Davamiyyəti müəllim siyahıdan qeyd edir');
  }
  private sign(id: string, step: number) {
    return hmac(this.env.AUTH_SECRET, 'attendance', `${id}.${step}`).subarray(0, 12);
  }

  // Qayıb səbəbi

  private canExplain(lesson: Lesson, guest: LessonGuest | undefined, status: AttendanceStatus | null) {
    return !lesson.cancelled && lesson.endsAt.getTime() > Date.now() - EXPLAIN_DAYS * DAY && !guest?.reasonOk && (status === null || status === 'ABSENT');
  }
  async explain(actor: Actor, id: string, text: string) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id }, include: { guests: { where: { studentId: actor.id } }, attendance: { where: { studentId: actor.id } } } });
    if (!lesson) throw notFound();
    await this.members.student(actor, lesson.groupId, true);
    if (!this.canExplain(lesson, lesson.guests[0], lesson.attendance[0]?.status ?? null)) throw fail(409, 'NO_REASON', 'Bu dərs üçün səbəb göndərmək olmur');
    const data = { reason: text, reasonAt: new Date(), reasonOk: null };
    await this.prisma.lessonGuest.upsert({ where: { lessonId_studentId: { lessonId: id, studentId: actor.id } }, create: { lessonId: id, studentId: actor.id, ...data }, update: data });
  }
  /** Dərs keçibsə, qəbul olunan səbəb dərhal "üzrlü" yazılır. Gələcək dərsdə isə təklif kimi gözləyir. */
  async answerReason(actor: Actor, id: string, studentId: string, accept: boolean) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw notFound();
    await this.members.teacher(actor, lesson.groupId, true);
    if (accept && lesson.startsAt.getTime() - ROOM_EARLY_MINUTES * MINUTE <= Date.now()) await this.lessons.setAttendance(actor, id, [{ studentId, status: 'EXCUSED' }]);
    const { count } = await this.prisma.lessonGuest.updateMany({ where: { lessonId: id, studentId, reason: { not: null } }, data: { reasonOk: accept } });
    if (!count) throw notFound();
  }

  // Yazıya razılıq

  async consentOf(studentId: string) {
    return (await this.prisma.recordingConsent.findUnique({ where: { studentId } }))?.allowed ?? null;
  }
  async setConsent(actor: Actor, studentId: string, allowed: boolean) {
    if (!(await this.prisma.parentStudent.count({ where: { parentId: actor.id, studentId } }))) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.recordingConsent.findUnique({ where: { studentId } });
      const data = { allowed, parentId: actor.id, at: new Date() };
      await tx.recordingConsent.upsert({ where: { studentId }, create: { studentId, ...data }, update: data });
      await this.audit.write({ action: 'recording.consent', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: studentId }, ...(old && { before: { allowed: old.allowed } }), after: { allowed } }, tx);
    });
    // Razılıq dərsin ortasında geri götürülsə, şagird dərhal susdurulur.
    for (const { lessonId } of await this.prisma.recording.findMany({ where: { endedAt: null, lesson: { group: { enrollments: { some: { studentId, leftAt: null } } } } }, select: { lessonId: true } })) {
      await this.rooms.refreshRights(lessonId);
      this.live.lessonChanged(lessonId);
    }
  }
}
