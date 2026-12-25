import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, type RawBodyRequest, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { absenceReasonSchema, boardInputSchema, breakoutsSchema, chatSchema, consentSchema, handSchema, pollInputSchema, qrScanSchema, reasonAnswerSchema, RECORD_CHUNK_MAX_BYTES, roomMuteSchema, roomPersonSchema, roomQuerySchema, roomQuizSchema, roomSettingsSchema, roomTokenSchema, voteSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, InArea, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { fail } from '../common/fail.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { AttendanceService } from './attendance.service.js';
import { RecordingsService } from './recordings.service.js';
import { RoomService } from './room.service.js';

const Id = () => Param('id', ParseUUIDPipe);

/** Dərs otağı: müəllim və şagird üçün ortaq. Üzvlük servisdə yoxlanır. */
@ApiTags('lesson-room')
@Controller()
export class RoomController {
  constructor(
    @Inject(RoomService) private readonly rooms: RoomService,
    @Inject(RecordingsService) private readonly recordings: RecordingsService,
  ) {}

  /** LiveKit serverinin xəbəri. İmzası yoxlanır. */
  @Public() @Post('lessons/webhook') @HttpCode(204)
  async webhook(@Req() request: RawBodyRequest<Request>, @Headers('authorization') authorization = '') {
    if (!request.rawBody) throw fail(400, 'EMPTY_BODY', 'Sorğu boşdur');
    await this.rooms.receive(request.rawBody, authorization);
  }

  @SignedIn() @Get('lessons/:id/room')
  view(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.rooms.view(actor, id);
  }
  @SignedIn() @Post('lessons/:id/room/enter') @HttpCode(200) @Accepts(roomTokenSchema)
  enter(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomTokenSchema)) { device, room }: z.output<typeof roomTokenSchema>) {
    return this.rooms.enter(actor, id, device, room);
  }
  @SignedIn() @Post('lessons/:id/room/hand') @HttpCode(204) @Accepts(handSchema)
  hand(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(handSchema)) { up }: z.output<typeof handSchema>) {
    return this.rooms.hand(actor, id, up);
  }
  @SignedIn() @Get('lessons/:id/room/chat')
  messages(@CurrentActor() actor: Actor, @Id() id: string, @Query(new ZodPipe(roomQuerySchema)) { room, after }: z.output<typeof roomQuerySchema>) {
    return this.rooms.messages(actor, id, room, after);
  }
  @SignedIn() @Post('lessons/:id/room/chat') @HttpCode(204) @Accepts(chatSchema)
  say(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(chatSchema)) { room, text }: z.output<typeof chatSchema>) {
    return this.rooms.say(actor, id, room, text);
  }
  @SignedIn() @Get('lessons/:id/room/board')
  board(@CurrentActor() actor: Actor, @Id() id: string, @Query(new ZodPipe(roomQuerySchema)) { room, after }: z.output<typeof roomQuerySchema>) {
    return this.rooms.board(actor, id, room, after);
  }
  @SignedIn() @Post('lessons/:id/room/board') @HttpCode(204) @Accepts(boardInputSchema)
  draw(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(boardInputSchema)) { room, elements }: z.output<typeof boardInputSchema>) {
    return this.rooms.draw(actor, id, room, elements);
  }
  @SignedIn() @Post('polls/:id/vote') @HttpCode(204) @Accepts(voteSchema)
  vote(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(voteSchema)) { option }: z.output<typeof voteSchema>) {
    return this.rooms.vote(actor, id, option);
  }

  @SignedIn() @Get('recordings/:id/link')
  link(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.recordings.link(actor, id);
  }
  /** Açar imzalıdır, adama bağlıdır və müvəqqətidir. Video hissə-hissə (Range) oxunur. */
  @SignedIn() @Get('recordings/open/:token')
  async open(@CurrentActor() actor: Actor, @Param('token') token: string, @Res() response: Response) {
    const path = await this.recordings.open(actor, token);
    await new Promise<void>((done, reject) => {
      response.type('video/webm').sendFile(path, { dotfiles: 'allow', cacheControl: false }, (error) => (!error || response.headersSent ? done() : reject(fail(404, 'NOT_FOUND', 'Yazı tapılmadı'))));
    });
  }
}

@ApiTags('lesson-room')
@InArea('teacher')
@Controller('teacher')
export class TeacherRoomController {
  constructor(
    @Inject(RoomService) private readonly rooms: RoomService,
    @Inject(RecordingsService) private readonly recordings: RecordingsService,
    @Inject(AttendanceService) private readonly attendance: AttendanceService,
  ) {}

  @Post('lessons/:id/room/open') @HttpCode(204)
  open(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.rooms.open(actor, id);
  }
  @Post('lessons/:id/room/close') @HttpCode(204)
  close(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.rooms.close(actor, id);
  }
  @Put('lessons/:id/room/settings') @HttpCode(204) @Accepts(roomSettingsSchema)
  settings(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomSettingsSchema)) body: z.output<typeof roomSettingsSchema>) {
    return this.rooms.settings(actor, id, body);
  }
  @Post('lessons/:id/room/admit') @HttpCode(204) @Accepts(roomPersonSchema)
  admit(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomPersonSchema)) { studentId }: z.output<typeof roomPersonSchema>) {
    return this.rooms.admit(actor, id, studentId);
  }
  @Post('lessons/:id/room/remove') @HttpCode(204) @Accepts(roomPersonSchema)
  remove(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomPersonSchema)) { studentId }: z.output<typeof roomPersonSchema>) {
    return this.rooms.removePerson(actor, id, studentId);
  }
  @Post('lessons/:id/room/mute') @HttpCode(204) @Accepts(roomMuteSchema)
  mute(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomMuteSchema)) { studentId }: z.output<typeof roomMuteSchema>) {
    return this.rooms.mute(actor, id, studentId);
  }
  @Post('lessons/:id/room/lower') @HttpCode(204) @Accepts(roomPersonSchema)
  lower(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomPersonSchema)) { studentId }: z.output<typeof roomPersonSchema>) {
    return this.rooms.lowerHand(actor, id, studentId);
  }
  @Put('lessons/:id/room/breakouts') @HttpCode(204) @Accepts(breakoutsSchema)
  breakouts(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(breakoutsSchema)) { rooms }: z.output<typeof breakoutsSchema>) {
    return this.rooms.breakouts(actor, id, rooms);
  }
  @Put('lessons/:id/room/quiz') @HttpCode(204) @Accepts(roomQuizSchema)
  quiz(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(roomQuizSchema)) { quizId }: z.output<typeof roomQuizSchema>) {
    return this.rooms.setQuiz(actor, id, quizId);
  }
  @Post('lessons/:id/room/polls') @HttpCode(204) @Accepts(pollInputSchema)
  ask(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(pollInputSchema)) body: z.output<typeof pollInputSchema>) {
    return this.rooms.ask(actor, id, body);
  }
  @Post('polls/:id/end') @HttpCode(204)
  endPoll(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.rooms.endPoll(actor, id);
  }

  // Yazı
  @Post('lessons/:id/recordings')
  record(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.recordings.start(actor, id);
  }
  @Post('recordings/:id/chunks/:index') @HttpCode(204) @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: RECORD_CHUNK_MAX_BYTES, files: 1, fields: 0 } }))
  chunk(@CurrentActor() actor: Actor, @Id() id: string, @Param('index', ParseIntPipe) index: number, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file?.buffer.length) throw fail(400, 'NO_FILE', 'Yazının hissəsi boşdur');
    return this.recordings.chunk(actor, id, index, file.buffer);
  }
  @Post('recordings/:id/stop') @HttpCode(204)
  stop(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.recordings.stop(actor, id);
  }
  @Delete('recordings/:id') @HttpCode(204)
  removeRecording(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.recordings.remove(actor, id);
  }

  // Davamiyyət
  /** İlk çağırış QR davamiyyətini başladır, ona görə GET deyil. */
  @Post('lessons/:id/qr') @HttpCode(200)
  qr(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attendance.qr(actor, id);
  }
  @Post('lessons/:id/reasons/:studentId') @HttpCode(204) @Accepts(reasonAnswerSchema)
  reason(@CurrentActor() actor: Actor, @Id() id: string, @Param('studentId', ParseUUIDPipe) studentId: string, @Body(new ZodPipe(reasonAnswerSchema)) { accept }: z.output<typeof reasonAnswerSchema>) {
    return this.attendance.answerReason(actor, id, studentId, accept);
  }
}

@ApiTags('lesson-room')
@InArea('student')
@Controller('student')
export class StudentRoomController {
  constructor(@Inject(AttendanceService) private readonly attendance: AttendanceService) {}

  @Get('lessons/:id')
  lesson(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attendance.student(actor, id);
  }
  @Post('lessons/:id/reason') @HttpCode(204) @Accepts(absenceReasonSchema)
  explain(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(absenceReasonSchema)) { text }: z.output<typeof absenceReasonSchema>) {
    return this.attendance.explain(actor, id, text);
  }
  @Post('attendance/scan') @HttpCode(200) @Accepts(qrScanSchema)
  scan(@CurrentActor() actor: Actor, @Body(new ZodPipe(qrScanSchema)) { code }: z.output<typeof qrScanSchema>) {
    return this.attendance.scan(actor, code);
  }
}

@ApiTags('parent')
@InArea('parent')
@Controller('parent')
export class ConsentController {
  constructor(@Inject(AttendanceService) private readonly attendance: AttendanceService) {}

  /** Valideynin dəyişə bildiyi yeganə şey: övladının video yazıya düşməsi. */
  @Put('children/:id/consent') @HttpCode(204) @Accepts(consentSchema)
  consent(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(consentSchema)) { allowed }: z.output<typeof consentSchema>) {
    return this.attendance.setConsent(actor, id, allowed);
  }
}
