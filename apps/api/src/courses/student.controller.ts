import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { joinSchema, submissionInputSchema } from '@sehne/shared';
import type { z } from 'zod';
import { CurrentActor, InArea } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { UsersService } from '../users/users.service.js';
import { AssignmentsService } from './assignments.service.js';
import { CabinetService } from './cabinet.service.js';
import { GradebookService } from './gradebook.service.js';
import { GroupsService } from './groups.service.js';
import { MembershipService } from './membership.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('student')
@InArea('student')
@Controller('student')
export class StudentController {
  constructor(
    @Inject(CabinetService) private readonly cabinet: CabinetService,
    @Inject(GroupsService) private readonly groups: GroupsService,
    @Inject(AssignmentsService) private readonly assignments: AssignmentsService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(MembershipService) private readonly members: MembershipService,
  ) {}

  @Get()
  today(@CurrentActor() actor: Actor) {
    return this.cabinet.student(actor);
  }
  @Post('join') @Accepts(joinSchema)
  join(@CurrentActor() actor: Actor, @Body(new ZodPipe(joinSchema)) { code }: z.output<typeof joinSchema>) {
    return this.groups.join(actor, code);
  }
  @Get('groups/:id/assignments')
  works(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.assignments.studentList(actor, id);
  }
  @Get('groups/:id/grades')
  async grades(@CurrentActor() actor: Actor, @Id() id: string) {
    await this.members.student(actor, id);
    return this.gradebook.report(id, actor.id);
  }
  @Get('assignments/:id')
  work(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.assignments.studentWork(actor, id);
  }
  @Put('assignments/:id/submission') @HttpCode(204) @Accepts(submissionInputSchema)
  submit(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(submissionInputSchema)) body: z.output<typeof submissionInputSchema>) {
    return this.assignments.submit(actor, id, body);
  }
}

/** Valideyn heç nəyi dəyişmir: burada yalnız GET var. */
@ApiTags('parent')
@InArea('parent')
@Controller('parent')
export class ParentController {
  constructor(
    @Inject(CabinetService) private readonly cabinet: CabinetService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  @Get('children')
  children(@CurrentActor() actor: Actor) {
    return this.users.childrenOf(actor.id);
  }
  @Get('children/:id')
  child(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.cabinet.child(actor.id, id);
  }
  @Get('children/:id/groups/:groupId')
  report(@CurrentActor() actor: Actor, @Id() id: string, @Param('groupId', ParseUUIDPipe) groupId: string) {
    return this.cabinet.childReport(actor.id, id, groupId);
  }
}
