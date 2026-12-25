import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { archiveInputSchema, archiveQuerySchema, langSchema, PDF_MAX_BYTES } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { fail } from '../common/fail.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { ArchiveService } from './archive.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('archive')
@Controller()
export class ArchiveController {
  constructor(@Inject(ArchiveService) private readonly archive: ArchiveService) {}

  @Public() @Get('archive')
  list(@Query(new ZodPipe(archiveQuerySchema)) query: z.output<typeof archiveQuerySchema>) {
    return this.archive.list(query);
  }

  @Public() @Get('archive/files/:id')
  async file(@Id() id: string, @Res() response: Response) {
    await this.download(response, await this.archive.publicFile(id));
  }

  @Public() @Get('archive/:slug')
  page(@Param('slug') slug: string, @Query(new ZodPipe(langSchema)) { lang }: z.output<typeof langSchema>) {
    return this.archive.page(slug, lang);
  }

  @Can('event.edit') @Get('admin/events/:id/archive')
  detail(@Id() id: string) {
    return this.archive.detail(id);
  }

  @Can('event.edit') @Put('admin/events/:id/archive') @HttpCode(204) @Accepts(archiveInputSchema)
  save(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(archiveInputSchema)) body: z.output<typeof archiveInputSchema>) {
    return this.archive.save(actor, id, body);
  }

  @Can('event.edit') @Post('admin/events/:id/archive/files') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PDF_MAX_BYTES, files: 1, fields: 0 } }))
  upload(@Id() id: string, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file) throw fail(400, 'NO_FILE', 'Fayl seç', { file: 'Fayl seç' });
    return this.archive.upload(id, file.buffer);
  }

  @Can('event.edit') @Get('admin/archive-files/:id')
  async staffFile(@Id() id: string, @Res() response: Response) {
    await this.download(response, await this.archive.staffFile(id));
  }

  /** Həmişə yüklənir, brauzerdə açılmır: PDF içindəki kod saytın adından işləməsin. */
  private download(response: Response, { path, name }: { path: string; name: string }) {
    return new Promise<void>((done, reject) => {
      response.type('application/pdf').download(path, name, { dotfiles: 'allow' }, (error) => (!error || response.headersSent ? done() : reject(fail(404, 'NOT_FOUND', 'Fayl tapılmadı'))));
    });
  }
}
