import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { commentSchema, COURSE_FILE_MAX_BYTES, feedQuerySchema, signUpSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { fail } from '../common/fail.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { CourseFilesService } from './course-files.service.js';
import { GroupsService } from './groups.service.js';
import { LessonsService } from './lessons.service.js';

const Id = () => Param('id', ParseUUIDPipe);

/** Qrupun müəllimi və şagirdi üçün ortaq hissə. Üzvlük servisdə yoxlanır, kənar adam 404 alır. */
@ApiTags('courses')
@Controller()
export class CoursesController {
  constructor(
    @Inject(GroupsService) private readonly groups: GroupsService,
    @Inject(LessonsService) private readonly lessons: LessonsService,
    @Inject(CourseFilesService) private readonly files: CourseFilesService,
  ) {}

  @Public() @Post('join') @HttpCode(204) @Accepts(signUpSchema)
  signUp(@Req() request: Request, @Body(new ZodPipe(signUpSchema)) body: z.output<typeof signUpSchema>) {
    return this.groups.signUp(body, request.ip ?? '');
  }

  @SignedIn() @Get('groups/:id')
  home(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.home(actor, id);
  }

  @SignedIn() @Get('groups/:id/feed')
  feed(@CurrentActor() actor: Actor, @Id() id: string, @Query(new ZodPipe(feedQuerySchema)) { page }: z.output<typeof feedQuerySchema>) {
    return this.groups.feed(actor, id, page);
  }

  @SignedIn() @Get('groups/:id/lessons')
  lessonList(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.lessons.list(actor, id);
  }

  @SignedIn() @Get('groups/:id/materials')
  materials(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.lessons.materials(actor, id);
  }

  @SignedIn() @Post('posts/:id/comments') @HttpCode(204) @Accepts(commentSchema)
  comment(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(commentSchema)) { text }: z.output<typeof commentSchema>) {
    return this.groups.addComment(actor, id, text);
  }

  @SignedIn() @Delete('comments/:id') @HttpCode(204)
  removeComment(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.groups.removeComment(actor, id);
  }

  @SignedIn() @Post('course-files') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: COURSE_FILE_MAX_BYTES, files: 1, fields: 0 } }))
  upload(@CurrentActor() actor: Actor, @UploadedFile() file: { buffer: Buffer; originalname: string } | undefined) {
    if (!file) throw fail(400, 'NO_FILE', 'Fayl seç', { file: 'Fayl seç' });
    return this.files.upload(actor, file);
  }

  @SignedIn() @Get('course-files/:id/link')
  link(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.files.link(actor, id);
  }

  /** Açar imzalıdır və 5 dəqiqə işləyir. Yalnız şəkil brauzerdə açılır, qalanı yüklənir. */
  @Public() @Get('course-files/open/:token')
  async open(@Param('token') token: string, @Res() response: Response) {
    const { path, name, mime, inline } = await this.files.open(token);
    await new Promise<void>((done, reject) => {
      response.attachment(name).type(mime);
      if (inline) response.setHeader('Content-Disposition', String(response.getHeader('Content-Disposition')).replace(/^attachment/, 'inline'));
      response.sendFile(path, { dotfiles: 'allow', cacheControl: false }, (error) => (!error || response.headersSent ? done() : reject(fail(404, 'NOT_FOUND', 'Fayl tapılmadı'))));
    });
  }
}
