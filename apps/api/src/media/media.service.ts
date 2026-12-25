import { Inject, Injectable } from '@nestjs/common';
import { EMPTY_TEXT, type Localized, type MediaRow } from '@sehne/shared';
import sharp, { type Metadata } from 'sharp';
import { FileStore } from './file-store.js';
import { uuidv7 } from './uuid.js';
import { fail, notFound } from '../common/fail.js';
import { mediaRow } from '../events/json.js';
import { PrismaService } from '../prisma/prisma.service.js';

const WIDTHS = [480, 960, 1920];
const FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);
const badImage = () => fail(400, 'BAD_IMAGE', 'Şəkil açılmadı. JPG, PNG, WebP və ya AVIF faylı seç', { file: 'Şəkil açılmadı' });

@Injectable()
export class MediaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FileStore) private readonly store: FileStore,
  ) {}

  /** Orijinal saxlanmır: şəkil yenidən WebP yazılır, ona görə gizli kod, yer (GPS) və cihaz məlumatı silinir. */
  async upload(data: Buffer): Promise<MediaRow> {
    const source = sharp(data, { limitInputPixels: 60_000_000, failOn: 'error' });
    const meta: Metadata = await source.metadata().catch(() => {
      throw badImage();
    });
    // Tip faylın adına yox, məzmununa görə yoxlanır. SVG qəbul olunmur.
    if (!meta.format || !FORMATS.has(meta.format)) throw badImage();
    // Telefon şəkli yan çevrili ola bilər, ölçü fırladılandan sonra götürülür.
    const width = meta.autoOrient.width;
    if (width < 320) throw fail(400, 'IMAGE_TOO_SMALL', 'Şəkil çox kiçikdir, eni ən azı 320 piksel olmalıdır', { file: 'Şəkil çox kiçikdir' });
    const widths = [...new Set(WIDTHS.map((target) => Math.min(target, width)))];

    const id = uuidv7();
    try {
      const sizes = await Promise.all(
        widths.map(async (target) => {
          const { data: file, info } = await source.clone().autoOrient().resize({ width: target }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
          await this.store.save(this.name(id, target), file);
          return info;
        }),
      );
      const largest = sizes.at(-1)!;
      return mediaRow(await this.prisma.mediaFile.create({ data: { id, width: largest.width, height: largest.height, widths, alt: EMPTY_TEXT } }));
    } catch (error) {
      await Promise.all(widths.map((target) => this.store.remove(this.name(id, target)).catch(() => undefined)));
      if (error instanceof Error && /Input|VipsJpeg|vips/i.test(error.message)) throw badImage();
      throw error;
    }
  }

  async setAlt(id: string, alt: Localized): Promise<MediaRow> {
    const { count } = await this.prisma.mediaFile.updateMany({ where: { id }, data: { alt } });
    if (!count) throw notFound();
    return mediaRow(await this.prisma.mediaFile.findUniqueOrThrow({ where: { id } }));
  }

  /** Təqdimatlar. id bazada yaranan UUID-dir, istifadəçinin fayl adı diskə düşmür. */
  async filePath(id: string) {
    await this.store.ready(`files/${id}.pdf`);
    return this.store.path(`files/${id}.pdf`);
  }
  saveFile(id: string, data: Buffer) {
    return this.store.save(`files/${id}.pdf`, data);
  }
  removeFile(id: string) {
    return this.store.remove(`files/${id}.pdf`);
  }

  /** id UUID, width isə tam ədəd kimi yoxlanıb: yol qovluqdan çıxa bilmir. */
  async path(id: string, width: number) {
    const name = this.name(id, width);
    // Uydurma ünvan Cloudinary-yə sorğu yaratmasın: əvvəl bazaya baxılır.
    if (!(await this.store.ready(name, async () => (await this.prisma.mediaFile.count({ where: { id, widths: { has: width } } })) > 0))) throw notFound();
    return this.store.path(name);
  }
  private name(id: string, width: number) {
    return `${id}-${width}.webp`;
  }
}
