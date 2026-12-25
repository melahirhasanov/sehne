import { Inject, Injectable } from '@nestjs/common';
import { type AdminGroup, type CourseDetail, type CourseInput, type CoursePerson, type CourseRow, fold, type GradePolicy, type GroupInput, type ScheduleRuleInput } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { read, words } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { byName, GradebookService, PERSON, rounded } from './gradebook.service.js';
import { averageOfStudents } from './grading.js';
import { syncLessons } from './schedule.js';

type Tx = Prisma.TransactionClient;
const WEEKDAYS = ['', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.', 'B.'];
const active = { where: { leftAt: null } } as const;
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const ruleOf = ({ weekday, start, end, place, link }: ScheduleRuleInput): ScheduleRuleInput => ({ weekday, start, end, place, link });
export const RULES = { orderBy: [{ weekday: 'asc' }, { start: 'asc' }] } satisfies Prisma.CourseGroup$rulesArgs;

const COURSE_WITH = { groups: { include: { _count: { select: { enrollments: active } } } } } satisfies Prisma.CourseInclude;
const courseRow = (row: Prisma.CourseGetPayload<{ include: typeof COURSE_WITH }>): CourseRow => ({ id: row.id, name: row.name, description: row.description, archived: row.archivedAt !== null, groups: row.groups.filter((group) => !group.archivedAt).length, students: row.groups.filter((group) => !group.archivedAt).reduce((sum, group) => sum + group._count.enrollments, 0) });

/** Kurs, qrup, cədvəl, müəllim təyini və şagird siyahısı. Jurnala admin yalnız baxır, qiyməti müəllim yazır. */
@Injectable()
export class CoursesAdminService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
  ) {}

  async list({ q, archived }: { q: string; archived: boolean }): Promise<CourseRow[]> {
    const rows = await this.prisma.course.findMany({ where: { AND: [{ archivedAt: archived ? { not: null } : null }, ...words(q).map((word) => ({ searchText: { contains: word } }))] }, include: COURSE_WITH, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 200 });
    return rows.map(courseRow);
  }

  async course(id: string): Promise<CourseDetail> {
    const row = await this.prisma.course.findUnique({ where: { id }, include: { groups: { orderBy: [{ archivedAt: { sort: 'desc', nulls: 'first' } }, { startsOn: 'desc' }, { id: 'asc' }], include: { teachers: { include: { teacher: PERSON } }, _count: { select: { enrollments: active } } } } } });
    if (!row) throw notFound();
    const averages = new Map<string, Awaited<ReturnType<GradebookService['load']>>>();
    for (const group of row.groups) averages.set(group.id, await this.gradebook.load(group.id));
    return {
      ...courseRow(row),
      // Qrupların ortası yox, bütün şagirdlərin ortası: böyük qrup kiçikdən çox təsir edir.
      average: rounded(averageOfStudents(row.groups.filter((group) => !group.archivedAt).flatMap((group) => averages.get(group.id)!.students.map((item) => item.average)))),
      list: row.groups.map((group) => ({ id: group.id, name: group.name, archived: group.archivedAt !== null, teachers: group.teachers.map((item) => item.teacher.name), students: group._count.enrollments, startsOn: isoDay(group.startsOn), endsOn: isoDay(group.endsOn), average: rounded(averages.get(group.id)!.average) })),
    };
  }

  async createCourse(actor: Actor, input: CourseInput) {
    return this.prisma.$transaction(async (tx) => {
      const { id } = await tx.course.create({ data: { name: input.name, description: input.description, searchText: fold(`${input.name} ${input.description}`) } });
      await this.audit.write({ action: 'course.created', actorId: actor.id, ip: actor.ip, target: { type: 'course', id }, after: { name: input.name } }, tx);
      return { id };
    });
  }

  async updateCourse(actor: Actor, id: string, input: CourseInput) {
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.course.findUnique({ where: { id } });
      if (!old) throw notFound();
      const now = new Date();
      await tx.course.update({ where: { id }, data: { name: input.name, description: input.description, searchText: fold(`${input.name} ${input.description}`), archivedAt: input.archived ? (old.archivedAt ?? now) : null } });
      if (input.archived && !old.archivedAt) await tx.courseGroup.updateMany({ where: { courseId: id, archivedAt: null }, data: { archivedAt: now, joinCode: null } });
      await this.audit.write({ action: 'course.updated', actorId: actor.id, ip: actor.ip, target: { type: 'course', id }, before: { name: old.name, state: old.archivedAt ? 'arxivdə' : '' }, after: { name: input.name, state: input.archived ? 'arxivdə' : '' } }, tx);
    });
  }

  async group(id: string): Promise<AdminGroup> {
    const row = await this.prisma.courseGroup.findUnique({ where: { id }, include: { course: true, rules: RULES, teachers: { include: { teacher: PERSON } }, enrollments: { ...active, include: { student: true } } } });
    if (!row) throw notFound();
    const teachers = row.teachers.map((item) => item.teacher).sort(byName);
    return {
      id: row.id,
      name: row.name,
      course: { id: row.course.id, name: row.course.name },
      startsOn: isoDay(row.startsOn),
      endsOn: isoDay(row.endsOn),
      archived: row.archivedAt !== null,
      teachers,
      teacherIds: teachers.map((item) => item.id),
      schedule: row.rules.map(ruleOf),
      policy: read<GradePolicy>(row.policy),
      students: row.enrollments.map(({ student, joinedAt }) => ({ id: student.id, name: student.name, email: student.email, joinedAt: joinedAt.toISOString(), invited: student.passwordHash === null })).sort(byName),
      kept: 0,
    };
  }

  async createGroup(actor: Actor, courseId: string, input: GroupInput) {
    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.findUnique({ where: { id: courseId } });
      if (!course) throw notFound();
      if (course.archivedAt) throw fail(409, 'COURSE_ARCHIVED', 'Kurs arxivdədir. Əvvəl onu arxivdən çıxar');
      const { id } = await tx.courseGroup.create({ data: { courseId, name: input.name, startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn), policy: input.policy } });
      await this.fill(tx, id, input);
      await this.audit.write({ action: 'group.created', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, after: await this.summary(tx, id) }, tx);
      return { id };
    });
  }

  async updateGroup(actor: Actor, id: string, input: GroupInput): Promise<{ kept: number }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "CourseGroup" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const old = await tx.courseGroup.findUnique({ where: { id }, include: { course: true } });
      if (!old) throw notFound();
      if (!input.archived && old.course.archivedAt) throw fail(409, 'COURSE_ARCHIVED', 'Kurs arxivdədir. Əvvəl onu arxivdən çıxar');
      const before = await this.summary(tx, id);
      await tx.courseGroup.update({ where: { id }, data: { name: input.name, startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn), policy: input.policy, archivedAt: input.archived ? (old.archivedAt ?? new Date()) : null, ...(input.archived && { joinCode: null }) } });
      const kept = await this.fill(tx, id, input);
      await this.audit.write({ action: 'group.updated', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, before, after: await this.summary(tx, id) }, tx);
      return { kept };
    });
  }

  private async fill(tx: Tx, id: string, input: GroupInput) {
    const current = (await tx.groupTeacher.findMany({ where: { groupId: id } })).map((item) => item.teacherId);
    const added = input.teacherIds.filter((item) => !current.includes(item));
    const valid = await tx.user.count({ where: { id: { in: added }, blockedAt: null, roles: { some: { roleKey: 'TEACHER' } } } });
    if (valid !== added.length) throw fail(400, 'NOT_TEACHER', 'Seçilənlərin hamısı müəllim olmalıdır', { teacherIds: 'Müəllim tapılmadı' });
    if (await tx.enrollment.count({ where: { groupId: id, leftAt: null, studentId: { in: input.teacherIds } } })) throw fail(409, 'IS_STUDENT', 'Bu şəxs qrupda şagirddir, eyni qrupda müəllim ola bilməz', { teacherIds: 'Qrupun şagirdini seçmisən' });
    await tx.groupTeacher.deleteMany({ where: { groupId: id, teacherId: { notIn: input.teacherIds } } });
    await tx.groupTeacher.createMany({ data: added.map((teacherId) => ({ groupId: id, teacherId })) });
    await tx.scheduleRule.deleteMany({ where: { groupId: id } });
    await tx.scheduleRule.createMany({ data: input.schedule.map((rule) => ({ ...ruleOf(rule), groupId: id })) });
    return syncLessons(tx, { id, startsOn: input.startsOn, endsOn: input.endsOn, archived: input.archived }, input.schedule);
  }

  private async summary(tx: Tx, id: string) {
    const row = await tx.courseGroup.findUniqueOrThrow({ where: { id }, include: { rules: RULES, teachers: { include: { teacher: PERSON } } } });
    return { name: row.name, startsOn: isoDay(row.startsOn), endsOn: isoDay(row.endsOn), teachers: row.teachers.map((item) => item.teacher.name).sort(), schedule: row.rules.map((rule) => `${WEEKDAYS[rule.weekday]} ${rule.start}–${rule.end}`), policy: policyText(read<GradePolicy>(row.policy)), state: row.archivedAt ? 'arxivdə' : '' };
  }

  async addStudents(actor: Actor, id: string, studentIds: string[]) {
    await this.prisma.$transaction(async (tx) => {
      const group = await tx.courseGroup.findUnique({ where: { id } });
      if (!group) throw notFound();
      if (group.archivedAt) throw fail(409, 'GROUP_ARCHIVED', 'Qrup arxivdədir');
      const unique = [...new Set(studentIds)];
      const students = await tx.user.findMany({ where: { id: { in: unique }, blockedAt: null, roles: { some: { roleKey: 'STUDENT' } } } });
      if (students.length !== unique.length) throw fail(400, 'NOT_STUDENT', 'Seçilənlərin hamısı şagird olmalıdır');
      for (const student of students) if (await enroll(tx, id, student.id)) await this.audit.write({ action: 'group.student_added', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, after: { name: student.name } }, tx);
    });
  }

  async removeStudent(actor: Actor, id: string, studentId: string) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.enrollment.updateMany({ where: { groupId: id, studentId, leftAt: null }, data: { leftAt: new Date() } });
      if (!count) throw notFound();
      const student = await tx.user.findUniqueOrThrow({ where: { id: studentId } });
      await this.audit.write({ action: 'group.student_removed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, before: { name: student.name } }, tx);
    });
  }

  /** Yalnız müəllim və şagirdlər: kurs meneceri işçilərin siyahısını buradan görmür. */
  async people({ role, q }: { role: 'TEACHER' | 'STUDENT'; q: string }): Promise<CoursePerson[]> {
    return this.prisma.user.findMany({ where: { blockedAt: null, roles: { some: { roleKey: role } }, ...(q && { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] }) }, select: { id: true, name: true, email: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 20 });
  }
}

export const policyText = ({ weights, attendance, presence }: GradePolicy) => `Quiz ${weights.QUIZ}%, Tapşırıq ${weights.ASSIGNMENT}%, İmtahan ${weights.EXAM}%, Davamiyyət ${weights.ATTENDANCE}% (${attendance.PRESENT}/${attendance.LATE}/${attendance.LEFT_EARLY}/${attendance.ABSENT}), qayıb ${presence.absentBelow}%, gecikmə ${presence.lateAfter} dəq, erkən çıxma ${presence.leftBelow}%`;

/** true: yeni qoşulub. Qayıdan şagirdin köhnə qiymətləri qalır, olmadığı dövrün işləri 0 sayılmır. */
export async function enroll(tx: Tx, groupId: string, studentId: string): Promise<boolean> {
  if (await tx.groupTeacher.count({ where: { groupId, teacherId: studentId } })) throw fail(409, 'IS_TEACHER', 'Qrupun müəllimi həmin qrupda şagird ola bilməz');
  const { count } = await tx.enrollment.createMany({ data: { groupId, studentId }, skipDuplicates: true });
  if (count) return true;
  return (await tx.enrollment.updateMany({ where: { groupId, studentId, leftAt: { not: null } }, data: { leftAt: null, joinedAt: new Date() } })).count > 0;
}
