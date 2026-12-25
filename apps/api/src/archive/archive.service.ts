import { Inject, Injectable } from '@nestjs/common';
import { type AdminArchive, type ArchiveCard, type ArchiveInput, type ArchiveList, type ArchivePageData, EMPTY_TEXT, type Locale, type Localized, pick, videoEmbed } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { archived, CatalogService } from '../events/catalog.service.js';
import { az, image, mediaRow, read, text, translatedIn } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAGE_SIZE = 12;
const PHOTOS = { orderBy: { position: 'asc' }, include: { media: true } } satisfies Prisma.EventArchive$photosArgs;
const FILES = { where: { position: { not: null } }, orderBy: { position: 'asc' } } satisfies Prisma.EventArchive$filesArgs;
type Video = { title: Localized; url: string };

const yearRange = (year: number): Prisma.EventWhereInput => ({ startsAt: { gte: new Date(`${year}-01-01T00:00:00+04:00`), lt: new Date(`${year + 1}-01-01T00:00:00+04:00`) } });

@Injectable()
export class ArchiveService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  async list({ lang, year, page }: { lang: Locale; year?: number; page: number }): Promise<ArchiveList> {
    const where: Prisma.EventWhereInput = { AND: [archived(), year ? yearRange(year) : {}] };
    const [rows, total, dates] = await Promise.all([
      this.prisma.event.findMany({
        where,
        include: { type: true, venue: true, cover: true, speakers: { where: { speaker: { visible: true } }, orderBy: { position: 'asc' }, include: { speaker: true } }, archive: { include: { photos: { ...PHOTOS, take: 1 }, _count: { select: { photos: true, files: { where: { position: { not: null } } } } } } } },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.event.count({ where }),
      this.prisma.event.findMany({ where: archived(), select: { startsAt: true } }),
    ]);
    const items = rows.map((row): ArchiveCard => ({
      slug: row.slug,
      title: text(row.title, lang),
      startsAt: row.startsAt!.toISOString(),
      type: { slug: row.type.slug, name: text(row.type.name, lang) },
      venue: row.venue && text(row.venue.name, lang),
      guests: row.speakers.map((item) => text(item.speaker.name, lang)),
      image: image(row.archive!.photos[0]?.media ?? row.cover, lang),
      counts: { photos: row.archive!._count.photos, videos: read<Video[]>(row.archive!.videos).length, files: row.archive!._count.files },
    }));
    const years = [...new Set(dates.map((row) => new Date(row.startsAt!.getTime() + 4 * 3_600_000).getUTCFullYear()))].sort((a, b) => b - a);
    return { items, total, page, pageSize: PAGE_SIZE, years };
  }

  async page(slug: string, lang: Locale): Promise<ArchivePageData> {
    const row = await this.prisma.event.findFirst({ where: { AND: [archived(), { slug }] }, include: { archive: { include: { photos: PHOTOS, files: FILES } } } });
    if (!row?.archive) throw notFound();
    const { archive } = row;
    const { title, summary, startsAt, endsAt, venue, guests, type } = await this.catalog.event(slug, lang);
    return {
      event: { slug, title, summary, startsAt, endsAt, type, venue: venue?.name ?? null, guests: guests.map((guest) => guest.name) },
      text: text(archive.text, lang),
      photos: archive.photos.map((item) => image(item.media, lang)!),
      videos: read<Video[]>(archive.videos).flatMap((item) => {
        const embed = videoEmbed(item.url);
        return embed ? [{ title: pick(item.title, lang), embed }] : [];
      }),
      files: archive.files.map((item) => ({ id: item.id, title: text(item.title, lang), size: item.size })),
      updatedAt: archive.updatedAt.toISOString(),
      locales: translatedIn(row.title, archive.text),
    };
  }

  /** Bağlı arxivin faylı linki bilənə də açılmır. */
  async publicFile(id: string) {
    return this.fileOf({ id, position: { not: null }, archive: { event: archived() } });
  }
  async staffFile(id: string) {
    return this.fileOf({ id });
  }
  private async fileOf(where: Prisma.ArchiveFileWhereInput) {
    const file = await this.prisma.archiveFile.findFirst({ where });
    if (!file) throw notFound();
    return { path: await this.media.filePath(file.id), name: `${az(file.title).replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim() || 'teqdimat'}.pdf` };
  }

  async detail(eventId: string): Promise<AdminArchive> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { archive: { include: { photos: PHOTOS, files: FILES } } } });
    if (!event) throw notFound();
    const { archive } = event;
    return {
      title: az(event.title),
      slug: event.slug,
      ended: event.endsAt !== null && event.endsAt < new Date(),
      onSite: event.status === 'PUBLISHED' && event.publishAt !== null && event.publishAt <= new Date(),
      visible: archive?.visible ?? false,
      text: archive ? read(archive.text) : EMPTY_TEXT,
      videos: archive ? read(archive.videos) : [],
      photos: archive?.photos.map((item) => mediaRow(item.media)) ?? [],
      files: archive?.files.map((item) => ({ id: item.id, size: item.size, title: read(item.title) })) ?? [],
    };
  }

  async upload(eventId: string, data: Buffer) {
    // Tip faylın adına yox, məzmununa görə yoxlanır.
    if (data.subarray(0, 5).toString('latin1') !== '%PDF-') throw fail(400, 'BAD_PDF', 'Yalnız PDF faylı yüklənir. PowerPoint-i "PDF kimi saxla" ilə çevir', { file: 'PDF seç' });
    await this.requireEvent(eventId);
    await this.prisma.eventArchive.upsert({ where: { eventId }, create: { eventId, text: EMPTY_TEXT, videos: [] }, update: {} });
    const file = await this.prisma.archiveFile.create({ data: { eventId, size: data.length, title: EMPTY_TEXT } });
    try {
      await this.media.saveFile(file.id, data);
    } catch (error) {
      await this.prisma.archiveFile.delete({ where: { id: file.id } });
      throw error;
    }
    return { id: file.id, size: file.size };
  }

  async save(actor: Actor, eventId: string, input: ArchiveInput) {
    if (input.visible && !input.photoIds.length && !input.videos.length && !input.files.length) throw fail(400, 'EMPTY_ARCHIVE', 'Arxivi açmaq üçün ən azı bir foto, video və ya təqdimat əlavə et');
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { archive: { include: { files: true, _count: { select: { photos: true } } } } } });
      if (!event) throw notFound();
      const files = event.archive?.files ?? [];
      if (input.files.some((item) => !files.some((row) => row.id === item.id))) throw fail(409, 'STALE', 'Fayllardan biri artıq silinib. Səhifəni yenilə');
      if ((await tx.mediaFile.count({ where: { id: { in: input.photoIds } } })) !== input.photoIds.length) throw fail(409, 'STALE', 'Fotolardan biri artıq yoxdur. Səhifəni yenilə');
      const data = { visible: input.visible, text: input.text, videos: input.videos };
      await tx.eventArchive.upsert({ where: { eventId }, create: { eventId, ...data }, update: data });
      await tx.archivePhoto.deleteMany({ where: { eventId } });
      await tx.archivePhoto.createMany({ data: input.photoIds.map((mediaId, position) => ({ eventId, mediaId, position })) });
      for (const [position, { id, title }] of input.files.entries()) await tx.archiveFile.update({ where: { id }, data: { title, position } });
      // Başqa pəncərədə indicə yüklənən fayl silinməsin deyə saxlanmamış fayl bir gün gözləyir.
      const day = new Date(Date.now() - 86_400_000);
      const old = files.filter((row) => !input.files.some((item) => item.id === row.id) && (row.position !== null || row.createdAt < day)).map((row) => row.id);
      await tx.archiveFile.deleteMany({ where: { id: { in: old } } });
      const count = (value: { visible: boolean; photos: number; videos: number; files: number }) => value;
      const before = event.archive && count({ visible: event.archive.visible, photos: event.archive._count.photos, videos: read<Video[]>(event.archive.videos).length, files: files.filter((row) => row.position !== null).length });
      await this.audit.write({ action: 'archive.updated', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: eventId }, ...(before && { before }), after: count({ visible: input.visible, photos: input.photoIds.length, videos: input.videos.length, files: input.files.length }) }, tx);
      return old;
    });
    await Promise.all(removed.map((id) => this.media.removeFile(id)));
  }

  private async requireEvent(id: string) {
    if (!(await this.prisma.event.count({ where: { id, deletedAt: null } }))) throw notFound();
  }
}
