import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { langQuerySchema, wishEditSchema, wishSchema, wishVoteSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { Can, Public } from '../access/access.decorators.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config/env.js';
import { visitorOf } from '../stage/visitor.js';
import { WishesService } from './wishes.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('wishes')
@Controller()
export class WishesController {
  constructor(
    @Inject(WishesService) private readonly wishes: WishesService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(ENV) private readonly env: Env,
  ) {}
  private visitor = (request: Request, response: Response) => visitorOf(request, response, this.env.NODE_ENV === 'production')!;
  /** E-poçt yazılıbsa, limit ona görə də var: başqasının qutusunu doldurmaq olmasın. */
  private async limit(request: Request, email: string) {
    await this.limits.hit('wish', request.ip ?? '', 200, 10);
    if (email) await this.limits.hit('wish-mail', email, 20, 60);
  }

  @Public() @Get('wishes')
  list(@Req() request: Request, @Query(new ZodPipe(langQuerySchema)) { lang }: z.output<typeof langQuerySchema>) {
    return this.wishes.list(visitorOf(request, null, false), lang);
  }
  @Public() @Post('wishes') @HttpCode(200) @Accepts(wishSchema)
  async add(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body(new ZodPipe(wishSchema)) body: z.output<typeof wishSchema>) {
    await this.limits.hit('wish-new', request.ip ?? '', 30, 60);
    await this.limit(request, body.email);
    return this.wishes.add(this.visitor(request, response), body);
  }
  @Public() @Put('wishes/:id/vote') @HttpCode(204) @Accepts(wishVoteSchema)
  async vote(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Id() id: string, @Body(new ZodPipe(wishVoteSchema)) body: z.output<typeof wishVoteSchema>) {
    await this.limit(request, body.email);
    await this.wishes.vote(this.visitor(request, response), id, body);
  }
  @Public() @Delete('wishes/:id/vote') @HttpCode(204)
  async unvote(@Req() request: Request, @Id() id: string) {
    await this.limit(request, '');
    await this.wishes.unvote(visitorOf(request, null, false), id);
  }

  @Can('request.manage') @Get('admin/wishes')
  admin() {
    return this.wishes.admin();
  }
  @Can('request.manage') @Put('admin/wishes/:id') @HttpCode(204) @Accepts(wishEditSchema)
  edit(@Id() id: string, @Body(new ZodPipe(wishEditSchema)) body: z.output<typeof wishEditSchema>) {
    return this.wishes.edit(id, body);
  }
}
