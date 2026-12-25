import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { askSchema, type EventLiveSettings, eventLiveSchema, type EventPollInput, eventPollSchema, langQuerySchema, onSchema, pollStatusSchema, pollVoteSchema, questionStatusSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config/env.js';
import { StageService } from './stage.service.js';
import { visitorOf } from './visitor.js';

const Id = () => Param('id', ParseUUIDPipe);

/** Zalda hamı eyni Wi-Fi-dadır, ona görə IP limiti genişdir, əsas limit adama görədir. */
@ApiTags('stage')
@Controller()
export class StageController {
  constructor(
    @Inject(StageService) private readonly stage: StageService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(ENV) private readonly env: Env,
  ) {}
  private visitor = (request: Request, response: Response) => visitorOf(request, response, this.env.NODE_ENV === 'production')!;

  @Public() @Get('events/:slug/live')
  view(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('slug') slug: string, @Query(new ZodPipe(langQuerySchema)) { lang }: z.output<typeof langQuerySchema>) {
    return this.stage.view(slug, this.visitor(request, response), lang);
  }
  @Public() @Get('events/:slug/live/screen')
  screen(@Param('slug') slug: string) {
    return this.stage.screen(slug);
  }
  @Public() @Post('events/:slug/live/questions') @HttpCode(204) @Accepts(askSchema)
  async ask(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('slug') slug: string, @Body(new ZodPipe(askSchema)) body: z.output<typeof askSchema>) {
    await this.limits.hit('stage-ask-ip', request.ip ?? '', 150, 10);
    await this.stage.ask(slug, this.visitor(request, response), body);
  }
  @Public() @Put('events/:slug/live/questions/:id/vote') @HttpCode(204) @Accepts(onSchema)
  async upvote(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('slug') slug: string, @Id() id: string, @Body(new ZodPipe(onSchema)) { on }: z.output<typeof onSchema>) {
    await this.limits.hit('stage-vote-ip', request.ip ?? '', 1500, 10);
    await this.stage.upvote(slug, this.visitor(request, response), id, on);
  }
  @Public() @Put('events/:slug/live/polls/:id/vote') @HttpCode(204) @Accepts(pollVoteSchema)
  async vote(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('slug') slug: string, @Id() id: string, @Body(new ZodPipe(pollVoteSchema)) { option }: z.output<typeof pollVoteSchema>) {
    await this.limits.hit('stage-vote-ip', request.ip ?? '', 1500, 10);
    await this.stage.vote(slug, this.visitor(request, response), id, option);
  }

  @Can('event.live') @Get('admin/events/:id/live')
  admin(@Id() id: string) {
    return this.stage.admin(id);
  }
  @Can('event.live') @Put('admin/events/:id/live') @HttpCode(204) @Accepts(eventLiveSchema)
  settings(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(eventLiveSchema)) body: EventLiveSettings) {
    return this.stage.settings(actor, id, body);
  }
  @Can('event.live') @Post('admin/events/:id/live/polls') @HttpCode(204) @Accepts(eventPollSchema)
  addPoll(@Id() id: string, @Body(new ZodPipe(eventPollSchema)) body: EventPollInput) {
    return this.stage.addPoll(id, body);
  }
  @Can('event.live') @Put('admin/live/questions/:id') @HttpCode(204) @Accepts(questionStatusSchema)
  question(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(questionStatusSchema)) { status }: z.output<typeof questionStatusSchema>) {
    return this.stage.setQuestion(actor, id, status);
  }
  @Can('event.live') @Put('admin/live/polls/:id') @HttpCode(204) @Accepts(eventPollSchema)
  editPoll(@Id() id: string, @Body(new ZodPipe(eventPollSchema)) body: EventPollInput) {
    return this.stage.editPoll(id, body);
  }
  @Can('event.live') @Put('admin/live/polls/:id/status') @HttpCode(204) @Accepts(pollStatusSchema)
  setPoll(@Id() id: string, @Body(new ZodPipe(pollStatusSchema)) { status }: z.output<typeof pollStatusSchema>) {
    return this.stage.setPoll(id, status);
  }
  @Can('event.live') @Put('admin/live/polls/:id/screen') @HttpCode(204) @Accepts(onSchema)
  showPoll(@Id() id: string, @Body(new ZodPipe(onSchema)) { on }: z.output<typeof onSchema>) {
    return this.stage.showPoll(id, on);
  }
  @Can('event.live') @Delete('admin/live/polls/:id') @HttpCode(204)
  removePoll(@Id() id: string) {
    return this.stage.removePoll(id);
  }
}
