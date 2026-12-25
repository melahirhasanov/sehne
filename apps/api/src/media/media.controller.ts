import { Body, Controller, Get, Inject, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { altSchema, IMAGE_MAX_BYTES } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { Can, Public } from '../access/access.decorators.js';
import { fail } from '../common/fail.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { MediaService } from './media.service.js';

@ApiTags('media')
@Controller()
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Public() @Get('media/:id/:width')
  async file(@Param('id', ParseUUIDPipe) id: string, @Param('width', ParseIntPipe) width: number, @Res() response: Response) {
    const path = await this.media.path(id, width);
    // Fayl heç vaxt dəyişmir: yeni şəkil yeni ünvan alır.
    await new Promise<void>((done, reject) => {
      response.type('webp').sendFile(path, { dotfiles: 'allow', cacheControl: false, headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } }, (error) => {
        if (!error || response.headersSent) return done();
        reject(fail(404, 'NOT_FOUND', 'Şəkil tapılmadı'));
      });
    });
  }

  @Can('event.edit', 'guest.edit') @Post('admin/media') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMAGE_MAX_BYTES, files: 1, fields: 0 } }))
  upload(@UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file) throw fail(400, 'NO_FILE', 'Şəkil seç', { file: 'Şəkil seç' });
    return this.media.upload(file.buffer);
  }

  @Can('event.edit', 'guest.edit') @Put('admin/media/:id') @Accepts(altSchema)
  setAlt(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(altSchema)) body: z.infer<typeof altSchema>) {
    return this.media.setAlt(id, body.alt);
  }
}
