import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type ApplicationInput, applicationSchema, applicationStatusSchema, type CoursePageInput, coursePageSchema, enrollSchema, langQuerySchema, practiceAnswerSchema, practiceQuerySchema } from '@sehne/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, InArea, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { CourseSiteService } from './course-site.service.js';
import { PracticeService } from './practice.service.js';

type Lang = z.output<typeof langQuerySchema>;
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('course-site')
@Controller()
export class CourseSiteController {
  constructor(
    @Inject(CourseSiteService) private readonly site: CourseSiteService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  @Public() @Get('course-pages')
  list(@Query(new ZodPipe(langQuerySchema)) { lang }: Lang) {
    return this.site.list(lang);
  }
  @Public() @Get('course-pages/:slug')
  page(@Param('slug') slug: string, @Query(new ZodPipe(langQuerySchema)) { lang }: Lang) {
    return this.site.page(slug, lang);
  }
  @Public() @Post('course-pages/:slug/applications') @HttpCode(204) @Accepts(applicationSchema)
  async apply(@Req() request: Request, @Param('slug') slug: string, @Body(new ZodPipe(applicationSchema)) body: ApplicationInput) {
    await this.limits.hit('application', request.ip ?? '', 10, 60);
    await this.limits.hit('application-mail', body.email, 3, 60);
    await this.site.apply(slug, body);
  }

  @Can('course.edit') @Get('admin/courses/:id/page')
  admin(@Id() id: string) {
    return this.site.admin(id);
  }
  @Can('course.edit') @Put('admin/courses/:id/page') @HttpCode(204) @Accepts(coursePageSchema)
  save(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(coursePageSchema)) body: CoursePageInput) {
    return this.site.save(actor, id, body);
  }
  @Can('course.edit') @Get('admin/applications')
  applications() {
    return this.site.applications();
  }
  @Can('course.edit') @Put('admin/applications/:id/status') @HttpCode(204) @Accepts(applicationStatusSchema)
  status(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(applicationStatusSchema)) { status }: z.output<typeof applicationStatusSchema>) {
    return this.site.setStatus(actor, id, status);
  }
  @Can('course.edit') @Post('admin/applications/:id/accept') @HttpCode(204) @Accepts(enrollSchema)
  accept(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(enrollSchema)) { groupId }: z.output<typeof enrollSchema>) {
    return this.site.accept(actor, id, groupId);
  }
}

@ApiTags('student')
@InArea('student')
@Controller('student')
export class PracticeController {
  constructor(@Inject(PracticeService) private readonly practice: PracticeService) {}

  @Get('achievements')
  achievements(@CurrentActor() actor: Actor) {
    return this.practice.achievements(actor.id);
  }
  @Get('topics')
  topics(@CurrentActor() actor: Actor) {
    return this.practice.topics(actor);
  }
  @Get('practice')
  set(@CurrentActor() actor: Actor, @Query(new ZodPipe(practiceQuerySchema)) { topic }: z.output<typeof practiceQuerySchema>) {
    return this.practice.set(actor, topic);
  }
  @Post('practice/:id') @HttpCode(200) @Accepts(practiceAnswerSchema)
  answer(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(practiceAnswerSchema)) { value }: z.output<typeof practiceAnswerSchema>) {
    return this.practice.answer(actor, id, value);
  }
}
