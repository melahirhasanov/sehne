import { Inject, Injectable } from '@nestjs/common';
import type { ChildOverview, GradeReport, PersonRef, StudentToday, TeacherToday } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { notFound } from '../common/fail.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AssignmentsService } from './assignments.service.js';
import { AttendanceService } from './attendance.service.js';
import { GradebookService, rounded } from './gradebook.service.js';
import { LessonsService } from './lessons.service.js';

const SOON_MS = 14 * 86_400_000;
const NEW_MS = 14 * 86_400_000;

/** Müəllim, şagird və valideynin birinci səhifəsi. */
@Injectable()
export class CabinetService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(LessonsService) private readonly lessons: LessonsService,
    @Inject(AssignmentsService) private readonly assignments: AssignmentsService,
    @Inject(AttendanceService) private readonly attendance: AttendanceService,
  ) {}

  async teacher(actor: Actor): Promise<TeacherToday> {
    const groups = await this.prisma.courseGroup.findMany({ where: { teachers: { some: { teacherId: actor.id } } }, include: { course: true, _count: { select: { enrollments: { where: { leftAt: null } } } } }, orderBy: [{ course: { name: 'asc' } }, { name: 'asc' }] });
    const active = groups.filter((group) => !group.archivedAt);
    const books = [];
    for (const group of active) books.push(await this.gradebook.load(group.id));
    return {
      groups: groups.map((group) => ({ id: group.id, name: group.name, course: group.course.name, students: group._count.enrollments, archived: group.archivedAt !== null })),
      lessons: await this.lessons.agenda(active.map((group) => group.id), null),
      toCheck: books.flatMap(({ group, students }) => group.assignments.flatMap((work) => {
        const pending = students.filter((item) => item.works.some((entry) => entry.work.id === work.id && entry.cell.state === 'pending')).length;
        return pending ? [{ id: work.id, title: work.title, group: { id: group.id, name: group.name }, pending, quiz: work.quiz?.mode ?? null }] : [];
      })),
      attention: books.flatMap((book) => this.gradebook.attention(book).map((item) => ({ ...item, group: { id: book.group.id, name: book.group.name } }))),
    };
  }

  async student(actor: Actor): Promise<StudentToday> {
    const { groups, books } = await this.groupsOf(actor.id);
    const works = await this.assignments.rowsOf(actor.id);
    const now = Date.now();
    const recent = await this.prisma.submission.findMany({ where: { studentId: actor.id, percent: { not: null }, gradedAt: { gt: new Date(now - NEW_MS) } }, orderBy: { gradedAt: 'desc' }, take: 5 });
    return {
      groups: groups.map((group) => ({ id: group.id, name: group.name, course: group.course.name, archived: group.archivedAt !== null, average: this.own(books.get(group.id)!, actor.id).average, scale: books.get(group.id)!.policy.scale })),
      lessons: await this.lessons.agenda(groups.map((group) => group.id), actor.id, 4),
      works: this.toDo(works, new Set(groups.filter((group) => !group.archivedAt).map((group) => group.id))),
      grades: recent.flatMap((item) => {
        const work = works.find((row) => row.id === item.assignmentId);
        return work ? [{ ...work, scale: books.get(work.group.id)!.policy.scale, gradedAt: item.gradedAt!.toISOString() }] : [];
      }),
      missed: await this.attendance.missed(actor.id),
    };
  }

  async child(parentId: string, studentId: string): Promise<ChildOverview> {
    const child = await this.childOf(parentId, studentId);
    const { groups, books } = await this.groupsOf(studentId);
    const works = await this.assignments.rowsOf(studentId);
    return {
      ...child,
      consent: await this.attendance.consentOf(studentId),
      groups: await Promise.all(groups.map(async (group) => {
        const book = books.get(group.id)!;
        const own = book.students.find((item) => item.student.id === studentId)!;
        return { id: group.id, name: group.name, course: group.course.name, archived: group.archivedAt !== null, scale: book.policy.scale, average: rounded(own.average), groupAverage: (await this.gradebook.report(group.id, studentId)).groupAverage, absent: own.attendance.filter((item) => item.status === 'ABSENT').length, missing: own.works.filter((item) => item.cell.state === 'missing').length };
      })),
      works: this.toDo(works, new Set(groups.filter((group) => !group.archivedAt).map((group) => group.id))),
      lessons: await this.lessons.agenda(groups.map((group) => group.id), studentId, 4),
    };
  }

  async childReport(parentId: string, studentId: string, groupId: string): Promise<GradeReport> {
    await this.childOf(parentId, studentId);
    return this.gradebook.report(groupId, studentId);
  }

  /** Valideyn yalnız özünə bağlanan övladı görür. */
  private async childOf(parentId: string, studentId: string): Promise<PersonRef> {
    const row = await this.prisma.parentStudent.findUnique({ where: { parentId_studentId: { parentId, studentId } }, include: { student: { select: { id: true, name: true } } } });
    if (!row) throw notFound();
    return row.student;
  }

  private async groupsOf(studentId: string) {
    const groups = await this.prisma.courseGroup.findMany({ where: { enrollments: { some: { studentId, leftAt: null } } }, include: { course: true }, orderBy: [{ archivedAt: { sort: 'desc', nulls: 'first' } }, { course: { name: 'asc' } }, { name: 'asc' }] });
    const books = new Map<string, Awaited<ReturnType<GradebookService['load']>>>();
    for (const group of groups) books.set(group.id, await this.gradebook.load(group.id));
    return { groups, books };
  }
  private own(book: Awaited<ReturnType<GradebookService['load']>>, studentId: string) {
    return { average: rounded(book.students.find((item) => item.student.id === studentId)?.average ?? null) };
  }
  /** Əvvəl geri qaytarılan və vaxtı keçən, sonra son tarixi yaxın olan işlər. Vaxtı bitmiş quizi daha etmək olmur, ona görə burada yoxdur. */
  private toDo(works: Awaited<ReturnType<AssignmentsService['rowsOf']>>, groups: Set<string>) {
    const until = Date.now() + SOON_MS;
    return works.filter((work) => groups.has(work.group.id) && work.online && (work.state === 'returned' || (work.state === 'missing' && !work.quiz) || (work.state === 'open' && Date.parse(work.dueAt) < until))).sort((a, b) => Number(b.state === 'returned') - Number(a.state === 'returned') || a.dueAt.localeCompare(b.dueAt)).slice(0, 12);
  }
}
