import { Inject, Injectable } from '@nestjs/common';
import { type AdminGuest, type AdminGuestRow, type AuditAction, type GuestInput, type GuestPrivate, type Paged } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { notFound } from '../common/fail.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toTrash } from '../site/trash.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { az, mediaRow, read, searchText, words } from './json.js';
import { explain, freeSlug } from './slug.js';

const PAGE_SIZE = 20;
const COUNT = { _count: { select: { events: true } } } as const;

@Injectable()
export class GuestsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(query: { q: string; page: number }): Promise<Paged<AdminGuestRow>> {
    const where: Prisma.SpeakerWhereInput = { AND: words(query.q).map((word) => ({ searchText: { contains: word } })) };
    const [rows, total] = await Promise.all([
      this.prisma.speaker.findMany({ where, include: COUNT, orderBy: [{ searchText: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.speaker.count({ where }),
    ]);
    return { total, page: query.page, pageSize: PAGE_SIZE, items: rows.map((row) => ({ id: row.id, slug: row.slug, name: az(row.name), role: az(row.role), visible: row.visible, events: row._count.events })) };
  }

  async detail(id: string): Promise<AdminGuest> {
    const row = await this.prisma.speaker.findUnique({ where: { id }, include: { ...COUNT, photo: true } });
    if (!row) throw notFound();
    return {
      id: row.id,
      events: row._count.events,
      guest: { name: read(row.name), role: read(row.role), bio: read(row.bio), links: read(row.links), visible: row.visible, photoId: row.photoId, slug: row.slug },
      photo: row.photo && mediaRow(row.photo),
    };
  }

  async create(actor: Actor, input: GuestInput) {
    const slug = input.slug ?? (await freeSlug(input.name.az, 'qonaq', async (value) => (await this.prisma.speaker.count({ where: { slug: value } })) > 0));
    return this.prisma
      .$transaction(async (tx) => {
        const row = await tx.speaker.create({ data: { ...input, slug, searchText: searchText(input.name, input.role) } });
        await this.record(tx, actor, 'guest.created', row.id, undefined, { name: input.name.az });
        return { id: row.id };
      })
      .catch(explain({ unique: ['slug', 'Bu ünvan başqa qonaqdadır'], reference: 'Seçilən şəkil artıq yoxdur, yenidən yüklə' }));
  }

  async update(actor: Actor, id: string, input: GuestInput) {
    await this.prisma
      .$transaction(async (tx) => {
        const before = await tx.speaker.findUnique({ where: { id } });
        if (!before) throw notFound();
        await tx.speaker.update({ where: { id }, data: { ...input, searchText: searchText(input.name, input.role) } });
        await this.record(tx, actor, 'guest.updated', id, { name: az(before.name), role: az(before.role), visible: before.visible }, { name: input.name.az, role: input.role.az, visible: input.visible });
      })
      .catch(explain({ unique: ['slug', 'Bu ünvan başqa qonaqdadır'], reference: 'Seçilən şəkil artıq yoxdur, yenidən yüklə' }));
  }

  async remove(actor: Actor, id: string) {
    await this.prisma
      .$transaction(async (tx) => {
        const found = await tx.speaker.findUnique({ where: { id }, include: { private: true } });
        if (!found) throw notFound();
        const { private: secret, ...row } = found;
        await toTrash(tx, actor, az(row.name), { type: 'guest', row, private: secret });
        await tx.speaker.delete({ where: { id } });
        await this.record(tx, actor, 'guest.deleted', id, { name: az(row.name) });
      })
      .catch(explain({ reference: 'Qonaq tədbirlərdə var, silinmir. Əvvəl tədbirdən çıxar və ya saytda gizlət' }));
  }

  async readPrivate(id: string): Promise<GuestPrivate> {
    const row = await this.prisma.speaker.findUnique({ where: { id }, include: { private: true } });
    if (!row) throw notFound();
    return { contract: row.private?.contract ?? '', fee: row.private?.fee ?? null, technical: row.private?.technical ?? '' };
  }

  /** Jurnala baxan hər kəs qonorarı görməməlidir, ona görə dəyərlər yazılmır. */
  async writePrivate(actor: Actor, id: string, input: GuestPrivate) {
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.speaker.count({ where: { id } }))) throw notFound();
      await tx.speakerPrivate.upsert({ where: { speakerId: id }, create: { speakerId: id, ...input }, update: input });
      await this.record(tx, actor, 'guest.private_updated', id);
    });
  }

  private record(tx: Prisma.TransactionClient, actor: Actor, action: AuditAction, id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'guest', id }, before, after }, tx);
  }
}
