import { Inject, Injectable } from '@nestjs/common';
import { type AssignmentInput, type FileNote, type GradeInput, type GradePolicy, type RubricRow, type scoresInputSchema, type StudentWork, type StudentWorkRow, type SubmissionInput, type SubmissionView, type TeacherSubmission, type TeacherWork, type TeacherWorkRow } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { read } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CourseFilesService, fileRef, FILES, markedFile } from './course-files.service.js';
import { byName, cellOf, PERSON, QUIZ_FACTS, workRow } from './gradebook.service.js';
import { latePenalty, workPercent } from './grading.js';
import { MembershipService } from './membership.service.js';

type Tx = Prisma.TransactionClient;
const WORK = { files: FILES, group: true, quiz: QUIZ_FACTS } satisfies Prisma.AssignmentInclude;
type Work = Prisma.AssignmentGetPayload<{ include: typeof WORK }>;
type Submission = Prisma.SubmissionGetPayload<{ include: { files: true } }>;
const stale = () => fail(409, 'STALE', 'Şagird işi yenicə dəyişib. Səhifəni yenilə və son variantı yoxla');

const detailOf = (work: Work) => ({ ...workRow(work), text: work.text, latePolicy: work.latePolicy, latePenalty: work.latePenalty, rubric: read<RubricRow[]>(work.rubric), files: work.files.map(fileRef) });
const groupOf = (work: Work) => ({ group: { id: work.group.id, name: work.group.name }, scale: read<GradePolicy>(work.group.policy).scale, archived: work.group.archivedAt !== null });

function submissionView(work: Work, submission: Submission | null, joinedAt: Date, viewer: 'teacher' | 'student'): SubmissionView {
  const cell = cellOf(work, submission, joinedAt, new Date());
  // Şagird rəyi və fayl üstündəki qeydləri iş yoxlanandan və ya qaytarılandan sonra görür.
  const open = viewer === 'teacher' || ['graded', 'returned', 'excused'].includes(cell.state);
  return {
    ...cell,
    text: submission?.text ?? '',
    url: submission?.url ?? '',
    files: submission?.files.map((file) => markedFile(file, open)) ?? [],
    submittedAt: submission?.submittedAt?.toISOString() ?? null,
    penalty: latePenalty(work, submission?.countedAt ?? null),
    feedback: open ? (submission?.feedback ?? '') : '',
    rubricPoints: open && submission ? read<number[]>(submission.rubricPoints) : [],
  };
}

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(CourseFilesService) private readonly files: CourseFilesService,
  ) {}

  // Müəllim

  async list(actor: Actor, groupId: string): Promise<TeacherWorkRow[]> {
    await this.members.teacher(actor, groupId);
    const now = new Date();
    const [works, students] = await Promise.all([this.prisma.assignment.findMany({ where: { groupId }, orderBy: [{ dueAt: 'desc' }, { id: 'desc' }], include: { submissions: true, quiz: QUIZ_FACTS } }), this.prisma.enrollment.findMany({ where: { groupId, leftAt: null } })]);
    return works.map((work) => {
      const states = students.map(({ studentId, joinedAt }) => cellOf(work, work.submissions.find((item) => item.studentId === studentId), joinedAt, now).state);
      return { ...workRow(work), published: work.publishedAt !== null, pending: states.filter((state) => state === 'pending').length, graded: states.filter((state) => state === 'graded').length, students: students.length };
    });
  }

  async detail(actor: Actor, id: string): Promise<TeacherWork> {
    const work = await this.work(actor, id);
    const [students, submissions] = await Promise.all([this.prisma.enrollment.findMany({ where: { groupId: work.groupId, leftAt: null }, include: { student: PERSON } }), this.prisma.submission.findMany({ where: { assignmentId: id } })]);
    const now = new Date();
    return {
      ...detailOf(work),
      ...groupOf(work),
      published: work.publishedAt !== null,
      hasGrades: submissions.some((item) => item.percent !== null),
      rows: students.toSorted((a, b) => byName(a.student, b.student)).map(({ student, joinedAt }) => {
        const submission = submissions.find((item) => item.studentId === student.id);
        return { ...student, ...cellOf(work, submission, joinedAt, now), submittedAt: submission?.submittedAt?.toISOString() ?? null };
      }),
    };
  }

  async create(actor: Actor, groupId: string, { fileIds, published, ...input }: AssignmentInput) {
    await this.members.teacher(actor, groupId, true);
    if (published) this.futureDue(input);
    return this.prisma.$transaction(async (tx) => {
      const { id } = await tx.assignment.create({ data: { ...input, dueAt: new Date(input.dueAt), groupId, publishedAt: published ? new Date() : null } });
      await this.files.attach(tx, actor, fileIds, { assignmentId: id });
      return { id };
    });
  }

  async update(actor: Actor, id: string, { fileIds, published, ...input }: AssignmentInput) {
    this.notQuiz(await this.work(actor, id, true));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Assignment" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const old = await tx.assignment.findUnique({ where: { id }, include: { submissions: true } });
      if (!old) throw notFound();
      const used = old.submissions.some((item) => item.submittedAt || item.percent !== null || item.excused);
      if (used && !published) throw fail(409, 'HAS_WORK', 'Şagirdlər işləməyə başlayıb, tapşırığı gizlətmək olmaz');
      if (used && input.online !== old.online) throw fail(409, 'HAS_WORK', 'Cavab və ya qiymət varkən işin növünü dəyişmək olmaz');
      const rules = (work: { maxPoints: number; rubric: unknown }) => JSON.stringify([work.maxPoints, read<RubricRow[]>(work.rubric as Prisma.JsonValue).map((row) => row.points)]);
      if (rules(old) !== rules(input) && old.submissions.some((item) => item.percent !== null)) throw fail(409, 'HAS_GRADES', 'Qiymət yazılıb, ona görə balı dəyişmək olmaz', { maxPoints: 'Qiymət yazılandan sonra dəyişmir' });
      const dueAt = new Date(input.dueAt);
      if (published && (!old.publishedAt || dueAt.getTime() !== old.dueAt.getTime())) this.futureDue(input);
      const work = await tx.assignment.update({ where: { id }, data: { ...input, dueAt, publishedAt: published ? (old.publishedAt ?? new Date()) : null } });
      // Son tarix və ya gecikmə qaydası dəyişəndə yazılmış qiymətlər də yenidən hesablanır.
      for (const item of old.submissions) {
        if (item.points === null) continue;
        const percent = workPercent(item.points, work, item.countedAt);
        if (percent !== item.percent) await tx.submission.update({ where: { id: item.id }, data: { percent } });
      }
      await this.files.attach(tx, actor, fileIds, { assignmentId: id });
    });
  }

  /** Vaxtı keçmiş iş dərc olunsa, bütün qrup o anda 0 alardı. */
  private futureDue(input: { online: boolean; dueAt: string }) {
    if (input.online && Date.parse(input.dueAt) <= Date.now()) throw fail(400, 'VALIDATION_FAILED', 'Son tarix keçib', { dueAt: 'Son tarix gələcəkdə olmalıdır' });
  }

  async remove(actor: Actor, id: string) {
    const work = await this.work(actor, id, true);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Assignment" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (await tx.submission.count({ where: { assignmentId: id, OR: [{ submittedAt: { not: null } }, { percent: { not: null } }, { excused: true }] } }) || (await tx.attempt.count({ where: { quizId: id } }))) throw fail(409, 'HAS_WORK', 'Cavab və ya qiymət var, tapşırığı silmək olmaz');
      await tx.assignment.delete({ where: { id } });
      await this.audit.write({ action: 'assignment.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: work.groupId }, before: { name: work.title } }, tx);
    });
  }

  async submission(actor: Actor, id: string, studentId: string): Promise<TeacherSubmission> {
    const work = await this.work(actor, id);
    const { rows } = await this.detail(actor, id);
    const { student, joinedAt } = await this.enrolled(this.prisma, work, studentId);
    const index = rows.findIndex((row) => row.id === studentId);
    return {
      work: { ...detailOf(work), ...groupOf(work) },
      student,
      submission: submissionView(work, await this.prisma.submission.findUnique({ where: { assignmentId_studentId: { assignmentId: id, studentId } }, include: { files: FILES } }), joinedAt, 'teacher'),
      next: [...rows.slice(index + 1), ...rows.slice(0, index)].find((row) => row.state === 'pending')?.id ?? null,
    };
  }

  async grade(actor: Actor, id: string, studentId: string, input: GradeInput) {
    const work = await this.published(actor, id);
    const rubric = read<RubricRow[]>(work.rubric);
    const byRubric = rubric.length > 0 && !input.excused && input.points !== null;
    if (byRubric && (input.rubric.length !== rubric.length || input.rubric.some((points, index) => points > rubric[index]!.points))) throw fail(400, 'BAD_POINTS', 'Meyarların ballarını yoxla', { points: 'Bal meyarın maksimumundan çox ola bilməz' });
    const points = input.excused ? null : byRubric ? input.rubric.reduce((sum, value) => sum + value, 0) : input.points;
    await this.prisma.$transaction(async (tx) => {
      const { student } = await this.enrolled(tx, work, studentId);
      const old = await this.lock(tx, id, studentId);
      if ((old.submittedAt?.toISOString() ?? null) !== input.seenAt) throw stale();
      await this.write(tx, actor, work, student, old, { points, excused: input.excused }, { feedback: input.feedback, rubricPoints: byRubric ? input.rubric : [] });
    });
  }

  /** Kağız üzərindəki iş: bütün qrupun balı bir dəfəyə yazılır. */
  async scores(actor: Actor, id: string, { scores }: z.output<typeof scoresInputSchema>) {
    const work = await this.published(actor, id);
    if (work.online) throw fail(409, 'ONLINE_WORK', 'Bu iş saytda təhvil verilir, hər cavabı ayrıca yoxla');
    await this.prisma.$transaction(async (tx) => {
      for (const { studentId, points, excused } of scores.toSorted((a, b) => (a.studentId < b.studentId ? -1 : 1))) {
        const { student } = await this.enrolled(tx, work, studentId);
        await this.write(tx, actor, work, student, await this.lock(tx, id, studentId), { points: excused ? null : points, excused }, {});
      }
    });
  }

  private async write(tx: Tx, actor: Actor, work: Work, student: { id: string; name: string }, old: { id: string; points: number | null; excused: boolean; countedAt: Date | null; gradedAt: Date | null }, next: { points: number | null; excused: boolean }, extra: { feedback?: string; rubricPoints?: number[] }) {
    if (next.points !== null && next.points > work.maxPoints) throw fail(400, 'BAD_POINTS', `${student.name}: ən çox ${work.maxPoints} bal olar`, { points: `Ən çox ${work.maxPoints} bal`, [`scores.${student.id}`]: `Ən çox ${work.maxPoints} bal` });
    const changed = next.points !== old.points || next.excused !== old.excused;
    const graded = next.points !== null;
    await tx.submission.update({ where: { id: old.id }, data: { ...extra, ...next, percent: graded ? workPercent(next.points!, work, old.countedAt) : null, gradedAt: graded ? (changed ? new Date() : old.gradedAt) : null, ...((graded || next.excused) && { returnedAt: null }) } });
    if (!changed) return;
    const show = (value: { points: number | null; excused: boolean }) => ({ work: work.title, grade: value.excused ? 'EXCUSED' : value.points === null ? 'NONE' : `${value.points} / ${work.maxPoints}`.replaceAll('.', ',') });
    await this.audit.write({ action: 'grade.changed', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: student.id }, before: show(old), after: show(next) }, tx);
  }

  /** Düzəliş üçün geri qaytarır: qiymət silinir, şagird son tarixdən asılı olmadan yenidən göndərə bilir. */
  async giveBack(actor: Actor, id: string, studentId: string, input: { feedback: string; seenAt: string | null }) {
    const work = await this.published(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { student } = await this.enrolled(tx, work, studentId);
      const old = await this.lock(tx, id, studentId);
      if (!old.submittedAt) throw fail(409, 'NOT_SUBMITTED', 'Şagird hələ iş göndərməyib');
      if (old.submittedAt.toISOString() !== input.seenAt) throw stale();
      await this.write(tx, actor, work, student, old, { points: null, excused: false }, { feedback: input.feedback, rubricPoints: [] });
      await tx.submission.update({ where: { id: old.id }, data: { returnedAt: new Date() } });
    });
  }

  async setNotes(actor: Actor, fileId: string, notes: FileNote[]) {
    const file = await this.prisma.courseFile.findUnique({ where: { id: fileId }, include: { submission: { include: { assignment: true } } } });
    if (!file?.submission) throw notFound();
    await this.members.teacher(actor, file.submission.assignment.groupId, true);
    await this.prisma.courseFile.update({ where: { id: fileId }, data: { notes } });
  }

  // Şagird

  async studentList(actor: Actor, groupId: string): Promise<StudentWorkRow[]> {
    await this.members.student(actor, groupId);
    return this.rowsOf(actor.id, { groupId });
  }

  async rowsOf(studentId: string, where: Prisma.AssignmentWhereInput = {}): Promise<StudentWorkRow[]> {
    const now = new Date();
    const works = await this.prisma.assignment.findMany({ where: { AND: [where, { publishedAt: { not: null }, group: { enrollments: { some: { studentId, leftAt: null } } } }] }, orderBy: [{ dueAt: 'desc' }, { id: 'desc' }], include: { quiz: QUIZ_FACTS, submissions: { where: { studentId } }, group: { include: { enrollments: { where: { studentId } } } } } });
    return works.map((work) => ({ ...workRow(work), group: { id: work.group.id, name: work.group.name }, ...cellOf(work, work.submissions[0], work.group.enrollments[0]!.joinedAt, now) }));
  }

  async studentWork(actor: Actor, id: string): Promise<StudentWork> {
    const work = await this.prisma.assignment.findUnique({ where: { id }, include: WORK });
    if (!work?.publishedAt) throw notFound();
    await this.members.student(actor, work.groupId);
    const { joinedAt } = await this.enrolled(this.prisma, work, actor.id);
    const submission = await this.prisma.submission.findUnique({ where: { assignmentId_studentId: { assignmentId: id, studentId: actor.id } }, include: { files: FILES } });
    const { group, scale } = groupOf(work);
    return { ...detailOf(work), group, scale, canSubmit: this.refusal(work, submission) === null, submission: submissionView(work, submission, joinedAt, 'student') };
  }

  private refusal(work: Work, submission: { excused: boolean; percent: number | null; returnedAt: Date | null } | null): string | null {
    if (work.group.archivedAt) return 'Qrup arxivdədir, iş qəbul olunmur';
    if (work.quiz) return 'Bu iş quiz səhifəsində verilir';
    if (!work.online) return 'Bu iş dərsdə, kağız üzərində verilir';
    if (submission?.excused) return 'Müəllim səni bu işdən azad edib';
    if (submission && submission.percent !== null) return 'İş yoxlanıb. Dəyişmək lazımdırsa, müəllimdən geri qaytarmasını istə';
    if (work.latePolicy === 'CLOSED' && work.dueAt <= new Date() && !submission?.returnedAt) return 'Son tarix keçib, iş qəbul olunmur';
    return null;
  }

  async submit(actor: Actor, id: string, { fileIds, ...input }: SubmissionInput) {
    await this.prisma.$transaction(async (tx) => {
      const work = await tx.assignment.findUnique({ where: { id }, include: WORK });
      if (!work?.publishedAt) throw notFound();
      await this.members.student(actor, work.groupId, true, tx);
      const old = await this.lock(tx, id, actor.id);
      const reason = this.refusal(work, old);
      if (reason) throw fail(409, 'NOT_ACCEPTED', reason);
      const now = new Date();
      await tx.submission.update({ where: { id: old.id }, data: { ...input, submittedAt: now, countedAt: old.returnedAt ? old.countedAt : now, returnedAt: null } });
      await this.files.attach(tx, actor, fileIds, { submissionId: old.id });
    });
  }

  // Ortaq

  private async work(actor: Actor, id: string, write = false): Promise<Work> {
    const work = await this.prisma.assignment.findUnique({ where: { id }, include: WORK });
    if (!work) throw notFound();
    await this.members.teacher(actor, work.groupId, write);
    return work;
  }
  /** Quizin balı cəhdlərdən hesablanır, əl ilə yazılan bal növbəti cəhddə itərdi. */
  private notQuiz(work: { quiz: unknown }) {
    if (work.quiz) throw fail(409, 'QUIZ_WORK', 'Bu quizdir. Onu quiz səhifəsində dəyiş');
  }
  private async published(actor: Actor, id: string) {
    const work = await this.work(actor, id, true);
    this.notQuiz(work);
    if (!work.publishedAt) throw fail(409, 'DRAFT', 'Qaralamaya qiymət yazılmır. Əvvəl tapşırığı qrupa göndər');
    return work;
  }
  private async enrolled(tx: Tx, work: Work, studentId: string) {
    const row = await tx.enrollment.findFirst({ where: { groupId: work.groupId, studentId, leftAt: null }, include: { student: PERSON } });
    if (!row) throw notFound();
    return row;
  }
  /** Şagirdin təhvili və müəllimin qiyməti eyni sətirdədir, biri digərini gözləyir. */
  private async lock(tx: Tx, assignmentId: string, studentId: string) {
    await tx.submission.createMany({ data: { assignmentId, studentId }, skipDuplicates: true });
    await tx.$queryRaw`SELECT "id" FROM "Submission" WHERE "assignmentId" = ${assignmentId}::uuid AND "studentId" = ${studentId}::uuid FOR UPDATE`;
    return tx.submission.findUniqueOrThrow({ where: { assignmentId_studentId: { assignmentId, studentId } } });
  }
}
