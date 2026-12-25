import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { assignmentInputSchema, attendanceInputSchema, bakuMonth, fileNotesSchema, gradeInputSchema, journalQuerySchema, lessonInputSchema, materialInputSchema, policySchema, postSchema, returnSchema, scoresInputSchema, slugify } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, InArea } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { AssignmentsService } from './assignments.service.js';
import { AttendanceService } from './attendance.service.js';
import { CabinetService } from './cabinet.service.js';
import { CoursesAdminService } from './courses-admin.service.js';
import { GradebookService } from './gradebook.service.js';
import { GroupsService } from './groups.service.js';
import { journalPdf, journalXlsx } from './journal-export.js';
import { LessonsService } from './lessons.service.js';
import { MembershipService } from './membership.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const StudentId = () => Param('studentId', ParseUUIDPipe);

@ApiTags('teacher')
@InArea('teacher')
@Controller('teacher')
export class TeacherController {
  constructor(
    @Inject(CabinetService) private readonly cabinet: CabinetService,
    @Inject(GroupsService) private readonly groups: GroupsService,
    @Inject(LessonsService) private readonly lessons: LessonsService,
    @Inject(AttendanceService) private readonly attendances: AttendanceService,
    @Inject(AssignmentsService) private readonly assignments: AssignmentsService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(CoursesAdminService) private readonly courses: CoursesAdminService,
  ) {}

  @Get()
  today(@CurrentActor() actor: Actor) {
    return this.cabinet.teacher(actor);
  }

  // Lent
  @Post('groups/:id/posts') @HttpCode(204) @Accepts(postSchema)
  addPost(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(postSchema)) { text }: z.output<typeof postSchema>) {
    return this.groups.addPost(actor, id, text);
  }
  @Put('posts/:id') @HttpCode(204) @Accepts(postSchema)
  editPost(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(postSchema)) { text }: z.output<typeof postSchema>) {
    return this.groups.editPost(actor, id, text);
  }
  @Delete('posts/:id') @HttpCode(204)
  removePost(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.removePost(actor, id);
  }

  // Şagirdlər və qayda
  @Get('groups/:id/students')
  students(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.students(actor, id);
  }
  @Delete('groups/:id/students/:studentId') @HttpCode(204)
  async removeStudent(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string) {
    await this.members.teacher(actor, id, true);
    await this.courses.removeStudent(actor, id, studentId);
  }
  @Get('groups/:id/students/:studentId/grades')
  async report(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string) {
    await this.members.teacher(actor, id);
    return this.gradebook.report(id, studentId);
  }
  @Post('groups/:id/code')
  renewCode(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.renewCode(actor, id);
  }
  @Delete('groups/:id/code') @HttpCode(204)
  closeCode(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.closeCode(actor, id);
  }
  @Get('groups/:id/policy')
  policy(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.policy(actor, id);
  }
  @Put('groups/:id/policy') @HttpCode(204) @Accepts(policySchema)
  setPolicy(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(policySchema)) body: z.output<typeof policySchema>) {
    return this.groups.setPolicy(actor, id, body);
  }

  // Jurnal
  @Get('groups/:id/journal')
  async journal(@CurrentActor() actor: Actor, @Id() id: string) {
    await this.members.teacher(actor, id);
    return this.gradebook.journal(id);
  }
  @Get('groups/:id/journal.xlsx')
  async xlsx(@CurrentActor() actor: Actor, @Id() id: string, @Query(new ZodPipe(journalQuerySchema)) { month }: z.output<typeof journalQuerySchema>, @Res() response: Response) {
    const { name } = await this.members.teacher(actor, id);
    const journal = await this.gradebook.journal(id);
    const file = await journalXlsx(month ? { ...journal, lessons: journal.lessons.filter((lesson) => bakuMonth(lesson.startsAt) === month) } : journal);
    response.attachment(`jurnal-${slugify(name) || 'qrup'}${month ? `-${month}` : ''}.xlsx`).send(file);
  }
  @Get('groups/:id/journal.pdf')
  async pdf(@CurrentActor() actor: Actor, @Id() id: string, @Res() response: Response) {
    const { name } = await this.members.teacher(actor, id);
    const file = await journalPdf(await this.gradebook.journal(id));
    response.attachment(`jurnal-${slugify(name) || 'qrup'}.pdf`).send(file);
  }

  // Dərslər
  @Post('groups/:id/lessons') @Accepts(lessonInputSchema)
  addLesson(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(lessonInputSchema)) body: z.output<typeof lessonInputSchema>) {
    return this.lessons.create(actor, id, body);
  }
  @Get('lessons/:id')
  lesson(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attendances.lesson(actor, id);
  }
  @Put('lessons/:id') @HttpCode(204) @Accepts(lessonInputSchema)
  editLesson(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(lessonInputSchema)) body: z.output<typeof lessonInputSchema>) {
    return this.lessons.update(actor, id, body);
  }
  @Put('lessons/:id/attendance') @HttpCode(204) @Accepts(attendanceInputSchema)
  attendance(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(attendanceInputSchema)) { marks }: z.output<typeof attendanceInputSchema>) {
    return this.lessons.setAttendance(actor, id, marks);
  }

  // Materiallar
  @Post('groups/:id/materials') @HttpCode(204) @Accepts(materialInputSchema)
  addMaterial(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(materialInputSchema)) body: z.output<typeof materialInputSchema>) {
    return this.lessons.saveMaterial(actor, id, null, body);
  }
  @Put('materials/:id') @HttpCode(204) @Accepts(materialInputSchema)
  editMaterial(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(materialInputSchema)) body: z.output<typeof materialInputSchema>) {
    return this.lessons.updateMaterial(actor, id, body);
  }
  @Delete('materials/:id') @HttpCode(204)
  removeMaterial(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.lessons.removeMaterial(actor, id);
  }

  // Tapşırıqlar
  @Get('groups/:id/assignments')
  works(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.assignments.list(actor, id);
  }
  @Post('groups/:id/assignments') @Accepts(assignmentInputSchema)
  addWork(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(assignmentInputSchema)) body: z.output<typeof assignmentInputSchema>) {
    return this.assignments.create(actor, id, body);
  }
  @Get('assignments/:id')
  work(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.assignments.detail(actor, id);
  }
  @Put('assignments/:id') @HttpCode(204) @Accepts(assignmentInputSchema)
  editWork(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(assignmentInputSchema)) body: z.output<typeof assignmentInputSchema>) {
    return this.assignments.update(actor, id, body);
  }
  @Delete('assignments/:id') @HttpCode(204)
  removeWork(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.assignments.remove(actor, id);
  }
  @Put('assignments/:id/scores') @HttpCode(204) @Accepts(scoresInputSchema)
  scores(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(scoresInputSchema)) body: z.output<typeof scoresInputSchema>) {
    return this.assignments.scores(actor, id, body);
  }
  @Get('assignments/:id/students/:studentId')
  submission(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string) {
    return this.assignments.submission(actor, id, studentId);
  }
  @Put('assignments/:id/students/:studentId') @HttpCode(204) @Accepts(gradeInputSchema)
  grade(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string, @Body(new ZodPipe(gradeInputSchema)) body: z.output<typeof gradeInputSchema>) {
    return this.assignments.grade(actor, id, studentId, body);
  }
  @Post('assignments/:id/students/:studentId/return') @HttpCode(204) @Accepts(returnSchema)
  giveBack(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string, @Body(new ZodPipe(returnSchema)) body: z.output<typeof returnSchema>) {
    return this.assignments.giveBack(actor, id, studentId, body);
  }
  @Put('course-files/:id/notes') @HttpCode(204) @Accepts(fileNotesSchema)
  notes(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(fileNotesSchema)) { notes }: z.output<typeof fileNotesSchema>) {
    return this.assignments.setNotes(actor, id, notes);
  }
}
