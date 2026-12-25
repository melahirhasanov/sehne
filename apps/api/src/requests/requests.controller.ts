import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { eventRequestSchema, langSchema, requestNoteSchema, requestsQuerySchema, requestStatusSchema } from '@sehne/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { text } from '../events/json.js';
import { RequestsService } from './requests.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('requests')
@Controller()
export class RequestsController {
  constructor(
    @Inject(RequestsService) private readonly requests: RequestsService,
    @Inject(RateLimitService) private readonly limit: RateLimitService,
  ) {}

  /** Formada bütün tiplər seçilir, saytda hələ tədbiri olmayanlar da. */
  @Public() @Get('event-requests/types')
  async types(@Query(new ZodPipe(langSchema)) { lang }: z.output<typeof langSchema>) {
    return (await this.requests.types()).map((row) => ({ id: row.id, name: text(row.name, lang) }));
  }

  /** Limit həm IP-yə, həm e-poçta görədir: başqasının qutusunu məktubla doldurmaq olmasın. */
  @Public() @Post('event-requests') @HttpCode(204) @Accepts(eventRequestSchema)
  async create(@Req() request: Request, @Body(new ZodPipe(eventRequestSchema)) body: z.output<typeof eventRequestSchema>) {
    await this.limit.hit('event-request', request.ip ?? '', 10, 60);
    await this.limit.hit('event-request-mail', body.email, 3, 60);
    await this.requests.create(body);
  }

  @Can('request.manage') @Get('admin/requests')
  board(@Query(new ZodPipe(requestsQuerySchema)) { q }: z.output<typeof requestsQuerySchema>) {
    return this.requests.board(q);
  }

  @Can('request.manage') @Get('admin/requests/:id')
  detail(@Id() id: string) {
    return this.requests.detail(id);
  }

  @Can('request.manage') @Put('admin/requests/:id/status') @HttpCode(204) @Accepts(requestStatusSchema)
  status(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(requestStatusSchema)) { status }: z.output<typeof requestStatusSchema>) {
    return this.requests.setStatus(actor, id, status);
  }

  @Can('request.manage') @Post('admin/requests/:id/notes') @HttpCode(204) @Accepts(requestNoteSchema)
  note(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(requestNoteSchema)) { text: note }: z.output<typeof requestNoteSchema>) {
    return this.requests.addNote(actor, id, note);
  }

  @Can('request.manage') @Delete('admin/requests/:id') @HttpCode(204)
  remove(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.requests.remove(actor, id);
  }
}
