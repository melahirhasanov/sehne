import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type BroadcastInput, broadcastSchema, type NoticePrefs, noticePrefsSchema, noticesQuerySchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { NoticesService } from './notices.service.js';

@ApiTags('notices')
@Controller()
export class NoticesController {
  constructor(
    @Inject(NoticesService) private readonly notices: NoticesService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  @SignedIn() @Get('notices')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(noticesQuerySchema)) { page }: z.output<typeof noticesQuerySchema>) {
    return this.notices.list(actor, page);
  }
  @SignedIn() @Get('notices/unread')
  async unread(@CurrentActor() actor: Actor) {
    return { unread: await this.notices.unread(actor) };
  }
  @SignedIn() @Post('notices/read') @HttpCode(204)
  readAll(@CurrentActor() actor: Actor) {
    return this.notices.read(actor);
  }
  @SignedIn() @Post('notices/:id/read') @HttpCode(204)
  read(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.notices.read(actor, id);
  }
  @SignedIn() @Get('notices/settings')
  prefs(@CurrentActor() actor: Actor) {
    return this.notices.prefs(actor);
  }
  @SignedIn() @Put('notices/settings') @HttpCode(204) @Accepts(noticePrefsSchema)
  setPrefs(@CurrentActor() actor: Actor, @Body(new ZodPipe(noticePrefsSchema)) body: NoticePrefs) {
    return this.notices.setPrefs(actor, body);
  }

  @Can('notice.send') @Get('admin/broadcasts')
  broadcasts() {
    return this.notices.broadcasts();
  }
  @Can('notice.send') @Post('admin/broadcasts') @HttpCode(200) @Accepts(broadcastSchema)
  async broadcast(@CurrentActor() actor: Actor, @Body(new ZodPipe(broadcastSchema)) body: BroadcastInput) {
    await this.limits.hit('broadcast', actor.id, 20, 60);
    return this.notices.broadcast(actor, body);
  }
}
