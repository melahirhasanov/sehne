import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { answersSchema, attemptGradesSchema, bankQuerySchema, IMPORT_MAX_BYTES, liveActionSchema, onSchema, proctorEventSchema, quizInputSchema, quizQuestionSchema, quizReviewSchema, quizStudentSchema } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, InArea } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { fail } from '../common/fail.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { AttemptsService } from './attempts.service.js';
import { templateXlsx } from './bank-import.js';
import { BankService } from './bank.service.js';
import { LiveQuizService } from './live-quiz.service.js';
import { QuizzesService } from './quizzes.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('teacher')
@InArea('teacher')
@Controller('teacher')
export class TeacherQuizController {
  constructor(
    @Inject(BankService) private readonly bank: BankService,
    @Inject(QuizzesService) private readonly quizzes: QuizzesService,
    @Inject(LiveQuizService) private readonly live: LiveQuizService,
  ) {}

  // Sual bankı
  @Get('bank')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(bankQuerySchema)) query: z.output<typeof bankQuerySchema>) {
    return this.bank.list(actor, query);
  }
  @Post('bank') @Accepts(quizQuestionSchema)
  add(@CurrentActor() actor: Actor, @Body(new ZodPipe(quizQuestionSchema)) body: z.output<typeof quizQuestionSchema>) {
    return this.bank.create(actor, body);
  }
  @Get('bank/template.xlsx')
  async template(@Res() response: Response) {
    response.attachment('sual-sablonu.xlsx').send(await templateXlsx());
  }
  @Post('bank/import') @HttpCode(200) @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 0 } }))
  import(@CurrentActor() actor: Actor, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file) throw fail(400, 'NO_FILE', 'Excel faylı seç', { file: 'Fayl seç' });
    return this.bank.import(actor, file.buffer);
  }
  @Get('bank/:id')
  one(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.bank.one(actor, id);
  }
  @Put('bank/:id') @HttpCode(204) @Accepts(quizQuestionSchema)
  edit(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(quizQuestionSchema)) body: z.output<typeof quizQuestionSchema>) {
    return this.bank.update(actor, id, body);
  }
  @Put('bank/:id/practice') @HttpCode(204) @Accepts(onSchema)
  practice(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(onSchema)) { on }: z.output<typeof onSchema>) {
    return this.bank.setPractice(actor, id, on);
  }
  @Delete('bank/:id') @HttpCode(204)
  remove(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.bank.remove(actor, id);
  }

  // Quiz və imtahan
  @Post('groups/:id/quizzes') @Accepts(quizInputSchema)
  create(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(quizInputSchema)) body: z.output<typeof quizInputSchema>) {
    return this.quizzes.create(actor, id, body);
  }
  @Get('quizzes/:id')
  detail(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.quizzes.detail(actor, id);
  }
  @Put('quizzes/:id') @HttpCode(204) @Accepts(quizInputSchema)
  update(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(quizInputSchema)) body: z.output<typeof quizInputSchema>) {
    return this.quizzes.update(actor, id, body);
  }
  @Put('quizzes/:id/review') @HttpCode(204) @Accepts(quizReviewSchema)
  review(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(quizReviewSchema)) { review }: z.output<typeof quizReviewSchema>) {
    return this.quizzes.setReview(actor, id, review);
  }
  @Get('quizzes/:id/analysis')
  analysis(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.quizzes.analysis(actor, id);
  }
  @Put('quizzes/:id/students/:studentId') @HttpCode(204) @Accepts(quizStudentSchema)
  student(@CurrentActor() actor: Actor, @Id() id: string, @Param('studentId', ParseUUIDPipe) studentId: string, @Body(new ZodPipe(quizStudentSchema)) body: z.output<typeof quizStudentSchema>) {
    return this.quizzes.setStudent(actor, id, studentId, body);
  }
  @Get('attempts/:id')
  attempt(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.quizzes.attempt(actor, id);
  }
  @Put('attempts/:id/grades') @HttpCode(204) @Accepts(attemptGradesSchema)
  grade(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(attemptGradesSchema)) body: z.output<typeof attemptGradesSchema>) {
    return this.quizzes.grade(actor, id, body);
  }

  // Canlı quiz
  @Get('quizzes/:id/live')
  board(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.live.teacher(actor, id);
  }
  @Post('quizzes/:id/live') @HttpCode(204) @Accepts(liveActionSchema)
  act(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(liveActionSchema)) body: z.output<typeof liveActionSchema>) {
    return this.live.act(actor, id, body);
  }
}

@ApiTags('student')
@InArea('student')
@Controller('student')
export class StudentQuizController {
  constructor(
    @Inject(AttemptsService) private readonly attempts: AttemptsService,
    @Inject(LiveQuizService) private readonly live: LiveQuizService,
  ) {}

  @Get('quizzes/:id')
  intro(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attempts.intro(actor, id);
  }
  @Post('quizzes/:id/attempts')
  start(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attempts.start(actor, id);
  }
  @Get('quizzes/:id/live')
  board(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.live.student(actor, id);
  }
  @Get('attempts/:id')
  view(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attempts.view(actor, id);
  }
  @Put('attempts/:id/answers') @HttpCode(204) @Accepts(answersSchema)
  save(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(answersSchema)) body: z.output<typeof answersSchema>) {
    return this.attempts.save(actor, id, body);
  }
  @Post('attempts/:id/submit') @HttpCode(204)
  submit(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.attempts.submit(actor, id);
  }
  @Post('attempts/:id/events') @HttpCode(204) @Accepts(proctorEventSchema)
  event(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(proctorEventSchema)) { kind }: z.output<typeof proctorEventSchema>) {
    return this.attempts.event(actor, id, kind);
  }
}
