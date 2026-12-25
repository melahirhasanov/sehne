import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { addStudentsSchema, courseInputSchema, coursesQuerySchema, groupInputSchema, peopleQuerySchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { CoursesAdminService } from './courses-admin.service.js';
import { GradebookService } from './gradebook.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const StudentId = () => Param('studentId', ParseUUIDPipe);

@ApiTags('admin')
@Controller('admin')
export class CoursesAdminController {
  constructor(
    @Inject(CoursesAdminService) private readonly courses: CoursesAdminService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
  ) {}

  @Can('course.edit') @Get('courses')
  list(@Query(new ZodPipe(coursesQuerySchema)) query: z.output<typeof coursesQuerySchema>) {
    return this.courses.list(query);
  }
  @Can('course.edit') @Post('courses') @Accepts(courseInputSchema)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(courseInputSchema)) body: z.output<typeof courseInputSchema>) {
    return this.courses.createCourse(actor, body);
  }
  @Can('course.edit') @Get('courses/:id')
  course(@Id() id: string) {
    return this.courses.course(id);
  }
  @Can('course.edit') @Put('courses/:id') @HttpCode(204) @Accepts(courseInputSchema)
  update(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(courseInputSchema)) body: z.output<typeof courseInputSchema>) {
    return this.courses.updateCourse(actor, id, body);
  }
  @Can('course.edit') @Post('courses/:id/groups') @Accepts(groupInputSchema)
  createGroup(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(groupInputSchema)) body: z.output<typeof groupInputSchema>) {
    return this.courses.createGroup(actor, id, body);
  }
  @Can('course.edit') @Get('course-people')
  people(@Query(new ZodPipe(peopleQuerySchema)) query: z.output<typeof peopleQuerySchema>) {
    return this.courses.people(query);
  }
  @Can('course.edit') @Get('groups/:id')
  group(@Id() id: string) {
    return this.courses.group(id);
  }
  @Can('course.edit') @Put('groups/:id') @Accepts(groupInputSchema)
  updateGroup(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(groupInputSchema)) body: z.output<typeof groupInputSchema>) {
    return this.courses.updateGroup(actor, id, body);
  }
  @Can('course.edit') @Post('groups/:id/students') @HttpCode(204) @Accepts(addStudentsSchema)
  addStudents(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(addStudentsSchema)) { studentIds }: z.output<typeof addStudentsSchema>) {
    return this.courses.addStudents(actor, id, studentIds);
  }
  @Can('course.edit') @Delete('groups/:id/students/:studentId') @HttpCode(204)
  removeStudent(@CurrentActor() actor: Actor, @Id() id: string, @StudentId() studentId: string) {
    return this.courses.removeStudent(actor, id, studentId);
  }
  @Can('journal.read') @Get('groups/:id/journal')
  journal(@Id() id: string) {
    return this.gradebook.journal(id);
  }
  @Can('journal.read') @Get('groups/:id/students/:studentId/grades')
  report(@Id() id: string, @StudentId() studentId: string) {
    return this.gradebook.report(id, studentId);
  }
}
