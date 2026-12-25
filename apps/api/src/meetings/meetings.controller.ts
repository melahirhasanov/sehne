import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type EventRoomInput, eventRoomSchema, GUEST_HEADER, guestActionSchema, meetingChatSchema, meetingDeviceSchema, meetingHandSchema, type MeetingInput, meetingInputSchema, meetingJoinSchema, meetingLangSchema, meetingModeSchema, meetingsQuerySchema } from '@sehne/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { MeetingsService } from './meetings.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const Guest = () => Headers(GUEST_HEADER);

/** Qonaq tərəfi: kod görüş linkindən və ya biletdən gəlir. */
@ApiTags('meetings')
@Public()
@Controller('meet/:code')
export class GuestMeetingController {
  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  @Get()
  async view(@Req() request: Request, @Param('code') code: string, @Query(new ZodPipe(meetingLangSchema)) { lang }: z.output<typeof meetingLangSchema>, @Guest() guest = '') {
    await this.limits.hit('meeting-view', request.ip ?? '', 6000, 10);
    return this.meetings.guestView(code, guest, lang);
  }
  @Post('join') @HttpCode(200) @Accepts(meetingJoinSchema)
  async join(@Req() request: Request, @Param('code') code: string, @Body(new ZodPipe(meetingJoinSchema)) { name }: z.output<typeof meetingJoinSchema>, @Guest() guest = '') {
    await this.limits.hit('meeting-join-ip', request.ip ?? '', 120, 10);
    return this.meetings.join(code, guest, name);
  }
  @Post('enter') @HttpCode(200)
  enter(@Param('code') code: string, @Guest() guest = '') {
    return this.meetings.enter(code, guest);
  }
  @Post('hand') @HttpCode(204) @Accepts(meetingHandSchema)
  hand(@Param('code') code: string, @Body(new ZodPipe(meetingHandSchema)) { up }: z.output<typeof meetingHandSchema>, @Guest() guest = '') {
    return this.meetings.hand(code, guest, up);
  }
  @Post('chat') @HttpCode(204) @Accepts(meetingChatSchema)
  say(@Param('code') code: string, @Body(new ZodPipe(meetingChatSchema)) { text }: z.output<typeof meetingChatSchema>, @Guest() guest = '') {
    return this.meetings.say(code, guest, text);
  }
}

/** Aparıcı müəllim də ola bilər, ona görə icazə servisdə yoxlanır. */
@ApiTags('meetings')
@SignedIn()
@Controller('meetings/:id')
export class HostMeetingController {
  constructor(@Inject(MeetingsService) private readonly meetings: MeetingsService) {}

  @Get()
  view(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.meetings.hostView(actor, id);
  }
  @Post('open') @HttpCode(204)
  open(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.meetings.open(actor, id);
  }
  @Post('close') @HttpCode(204)
  close(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.meetings.close(actor, id);
  }
  @Post('enter') @HttpCode(200) @Accepts(meetingDeviceSchema)
  enter(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(meetingDeviceSchema)) { device }: z.output<typeof meetingDeviceSchema>) {
    return this.meetings.hostEnter(actor, id, device);
  }
  @Post('chat') @HttpCode(204) @Accepts(meetingChatSchema)
  say(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(meetingChatSchema)) { text }: z.output<typeof meetingChatSchema>) {
    return this.meetings.hostSay(actor, id, text);
  }
  @Put('mode') @HttpCode(204) @Accepts(meetingModeSchema)
  mode(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(meetingModeSchema)) body: z.output<typeof meetingModeSchema>) {
    return this.meetings.mode(actor, id, body);
  }
  @Post('guests/:guestId') @HttpCode(204) @Accepts(guestActionSchema)
  act(@CurrentActor() actor: Actor, @Id() id: string, @Param('guestId', ParseUUIDPipe) guestId: string, @Body(new ZodPipe(guestActionSchema)) { action }: z.output<typeof guestActionSchema>) {
    return this.meetings.act(actor, id, guestId, action);
  }
}

@ApiTags('admin')
@Can('meeting.run')
@Controller('admin')
export class AdminMeetingsController {
  constructor(@Inject(MeetingsService) private readonly meetings: MeetingsService) {}

  @Get('meetings')
  list(@Query(new ZodPipe(meetingsQuerySchema)) { when }: z.output<typeof meetingsQuerySchema>) {
    return this.meetings.list(when);
  }
  @Get('meetings/staff')
  staff() {
    return this.meetings.staff();
  }
  @Post('meetings') @Accepts(meetingInputSchema)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(meetingInputSchema)) body: MeetingInput) {
    return this.meetings.save(actor, null, body);
  }
  @Put('meetings/:id') @HttpCode(200) @Accepts(meetingInputSchema)
  update(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(meetingInputSchema)) body: MeetingInput) {
    return this.meetings.save(actor, id, body);
  }
  @Delete('meetings/:id') @HttpCode(204)
  remove(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.meetings.remove(actor, id);
  }
  @Get('events/:id/meeting')
  eventRoom(@Id() id: string) {
    return this.meetings.eventRoom(id);
  }
  @Put('events/:id/meeting') @HttpCode(204) @Accepts(eventRoomSchema)
  setEventRoom(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(eventRoomSchema)) body: EventRoomInput) {
    return this.meetings.setEventRoom(actor, id, body);
  }
}
