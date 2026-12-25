import { Inject, Injectable } from '@nestjs/common';
import { type AgendaLesson, type AttendanceStatus, type LessonInput, type LessonRow, type MaterialInput, type MaterialRow, type PersonRef, type TeacherLesson, videoEmbed } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CourseFilesService, fileRef, FILES } from './course-files.service.js';
import { byName, PERSON } from './gradebook.service.js';
import { MembershipService } from './membership.service.js';

const MATERIAL = { files: FILES, lesson: true } satisfies Prisma.MaterialInclude;
const LESSON = { attendance: { select: { studentId: true, status: true } } } satisfies Prisma.LessonInclude;
type Row = Prisma.LessonGetPayload<{ include: typeof LESSON }>;
/** Siyahını dərs başlamazdan bir az əvvəl açmaq olur. */
const EARLY_MS = 30 * 60_000;

const materialRow = (row: Prisma.MaterialGetPayload<{ include: typeof MATERIAL }>): MaterialRow => ({ id: row.id, title: row.title, text: row.text, url: row.url, embed: row.url ? videoEmbed(row.url) : null, lesson: row.lesson && { id: row.lesson.id, startsAt: row.lesson.startsAt.toISOString(), topic: row.lesson.topic }, files: row.files.map(fileRef), at: row.createdAt.toISOString() });
/** studentId verilsə, yalnız onun öz davamiyyəti görünür. */
const lessonRow = (row: Row, studentId: string | null): LessonRow => ({ id: row.id, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), topic: row.topic, note: row.note, place: row.place, link: row.link, cancelled: row.cancelled, attendance: (studentId && row.attendance.find((item) => item.studentId === studentId)?.status) || null, marked: studentId ? 0 : row.attendance.length, live: row.roomOpenedAt !== null && row.roomClosedAt === null && !row.cancelled });

@Injectable()
export class LessonsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(CourseFilesService) private readonly files: CourseFilesService,
  ) {}

  async list(actor: Actor, groupId: string): Promise<LessonRow[]> {
    const { role } = await this.members.member(actor, groupId);
    const rows = await this.prisma.lesson.findMany({ where: { groupId }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], include: LESSON });
    return rows.map((row) => lessonRow(row, role === 'student' ? actor.id : null));
  }

  /** İndi gedən və qarşıdakı bir həftənin dərsləri. */
  async agenda(groupIds: string[], studentId: string | null, take = 6): Promise<AgendaLesson[]> {
    const now = new Date();
    const rows = await this.prisma.lesson.findMany({ where: { groupId: { in: groupIds }, group: { archivedAt: null }, endsAt: { gt: now }, startsAt: { lt: new Date(now.getTime() + 7 * 86_400_000) } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take, include: { ...LESSON, group: PERSON } });
    return rows.map((row) => ({ ...lessonRow(row, studentId), group: row.group }));
  }

  /** Üzvlüyü çağıran yoxlayır. */
  async forStudent(id: string, studentId: string) {
    const { materials, ...row } = await this.prisma.lesson.findUniqueOrThrow({ where: { id }, include: { ...LESSON, materials: { include: MATERIAL, orderBy: { id: 'asc' } } } });
    return { row: lessonRow(row, studentId), materials: materials.map(materialRow) };
  }

  async detail(actor: Actor, id: string): Promise<Omit<TeacherLesson, 'roster' | 'phase' | 'recordings' | 'history'> & { roster: (PersonRef & { status: AttendanceStatus | null })[] }> {
    const row = await this.prisma.lesson.findUnique({ where: { id }, include: { ...LESSON, materials: { include: MATERIAL, orderBy: { id: 'asc' } }, group: { include: { enrollments: { where: { leftAt: null }, include: { student: PERSON } } } } } });
    if (!row) throw notFound();
    await this.members.teacher(actor, row.groupId);
    return {
      ...lessonRow(row, null),
      group: { id: row.group.id, name: row.group.name },
      archived: row.group.archivedAt !== null,
      roster: row.group.enrollments.map((item) => item.student).sort(byName).map((student) => ({ ...student, status: row.attendance.find((item) => item.studentId === student.id)?.status ?? null })),
      materials: row.materials.map(materialRow),
    };
  }

  async create(actor: Actor, groupId: string, input: LessonInput) {
    await this.members.teacher(actor, groupId, true);
    return this.prisma.lesson.create({ data: { ...input, groupId, edited: true }, select: { id: true } });
  }

  async update(actor: Actor, id: string, input: LessonInput) {
    await this.own(actor, id, true);
    await this.prisma.lesson.update({ where: { id }, data: { ...input, edited: true } });
  }

  async setAttendance(actor: Actor, id: string, marks: { studentId: string; status: AttendanceStatus | null }[]) {
    const lesson = await this.own(actor, id, true);
    if (lesson.cancelled) throw fail(409, 'LESSON_CANCELLED', 'Dərs ləğv olunub, davamiyyət yazılmır');
    if (lesson.startsAt.getTime() > Date.now() + EARLY_MS) throw fail(409, 'LESSON_LATER', 'Davamiyyət dərsə 30 dəqiqə qalmış açılır');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Lesson" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const [students, old] = await Promise.all([tx.enrollment.findMany({ where: { groupId: lesson.groupId, leftAt: null }, include: { student: PERSON } }), tx.attendance.findMany({ where: { lessonId: id } })]);
      const before: { name: string; status: string }[] = [];
      const after: { name: string; status: string }[] = [];
      for (const { studentId, status } of marks) {
        const student = students.find((item) => item.studentId === studentId)?.student;
        if (!student) throw fail(409, 'STALE', 'Şagirdlərdən biri qrupdan çıxıb. Səhifəni yenilə');
        const was = old.find((item) => item.studentId === studentId)?.status ?? null;
        if (was === status) continue;
        if (status) await tx.attendance.upsert({ where: { lessonId_studentId: { lessonId: id, studentId } }, create: { lessonId: id, studentId, status }, update: { status } });
        else await tx.attendance.deleteMany({ where: { lessonId: id, studentId } });
        await tx.attendanceChange.create({ data: { lessonId: id, studentId, byId: actor.id, from: was, to: status } });
        if (was) before.push({ name: student.name, status: was });
        after.push({ name: student.name, status: status ?? 'NONE' });
      }
      if (after.length) await this.audit.write({ action: 'attendance.changed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: lesson.groupId }, before: { at: lesson.startsAt.toISOString(), marks: before }, after: { marks: after } }, tx);
    });
  }

  private async own(actor: Actor, id: string, write: boolean) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw notFound();
    await this.members.teacher(actor, lesson.groupId, write);
    return lesson;
  }

  // Materiallar

  async materials(actor: Actor, groupId: string): Promise<MaterialRow[]> {
    await this.members.member(actor, groupId);
    return (await this.prisma.material.findMany({ where: { groupId }, orderBy: { id: 'desc' }, include: MATERIAL })).map(materialRow);
  }

  async saveMaterial(actor: Actor, groupId: string, id: string | null, { fileIds, ...input }: MaterialInput) {
    await this.members.teacher(actor, groupId, true);
    await this.prisma.$transaction(async (tx) => {
      if (input.lessonId && !(await tx.lesson.count({ where: { id: input.lessonId, groupId } }))) throw fail(400, 'BAD_LESSON', 'Dərs tapılmadı', { lessonId: 'Dərsi yenidən seç' });
      const row = id ? await tx.material.update({ where: { id }, data: input }) : await tx.material.create({ data: { ...input, groupId } });
      await this.files.attach(tx, actor, fileIds, { materialId: row.id });
    });
  }
  async updateMaterial(actor: Actor, id: string, input: MaterialInput) {
    const material = await this.prisma.material.findUnique({ where: { id } });
    if (!material) throw notFound();
    await this.saveMaterial(actor, material.groupId, id, input);
  }
  async removeMaterial(actor: Actor, id: string) {
    const material = await this.prisma.material.findUnique({ where: { id } });
    if (!material) throw notFound();
    await this.members.teacher(actor, material.groupId, true);
    await this.prisma.material.deleteMany({ where: { id } });
  }
}
