import { Inject, Injectable } from '@nestjs/common';
import { type AdminType, type AdminVenue, type AuditAction, type Localized, type Paged, slugify, type VenueInput } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toTrash } from '../site/trash.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { az, read, searchText, words } from './json.js';
import { explain, freeSlug } from './slug.js';

const PAGE_SIZE = 20;
const VENUE = { halls: { orderBy: { position: 'asc' } }, _count: { select: { events: true } } } satisfies Prisma.VenueInclude;
const toVenue = (row: Prisma.VenueGetPayload<{ include: typeof VENUE }>): AdminVenue => ({
  id: row.id,
  name: read(row.name),
  address: read(row.address),
  lat: row.lat,
  lng: row.lng,
  halls: row.halls.map((hall) => ({ id: hall.id, name: read<Localized>(hall.name), capacity: hall.capacity })),
  events: row._count.events,
});

/** Məkanlar, zallar və tədbir tipləri. */
@Injectable()
export class VenuesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(query: { q: string; page: number }): Promise<Paged<AdminVenue>> {
    const where: Prisma.VenueWhereInput = { AND: words(query.q).map((word) => ({ searchText: { contains: word } })) };
    const [rows, total] = await Promise.all([
      this.prisma.venue.findMany({ where, include: VENUE, orderBy: [{ searchText: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.venue.count({ where }),
    ]);
    return { total, page: query.page, pageSize: PAGE_SIZE, items: rows.map(toVenue) };
  }

  async detail(id: string): Promise<AdminVenue> {
    const row = await this.prisma.venue.findUnique({ where: { id }, include: VENUE });
    if (!row) throw notFound();
    return toVenue(row);
  }

  async create(actor: Actor, { halls, ...input }: VenueInput) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.venue.create({ data: { ...input, searchText: searchText(input.name, input.address), halls: { create: halls.map(({ name, capacity }, position) => ({ name, capacity, position })) } } });
      await this.record(tx, actor, 'venue.created', 'venue', row.id, undefined, { name: input.name.az });
      return { id: row.id };
    });
  }

  async update(actor: Actor, id: string, { halls, ...input }: VenueInput) {
    await this.prisma
      .$transaction(async (tx) => {
        const before = await tx.venue.findUnique({ where: { id }, include: VENUE });
        if (!before) throw notFound();
        const keep = halls.flatMap((hall) => (hall.id ? [hall.id] : []));
        if (keep.some((hallId) => !before.halls.some((hall) => hall.id === hallId))) throw fail(400, 'WRONG_HALL', 'Zal bu məkana aid deyil. Səhifəni yenilə');
        await tx.hall.deleteMany({ where: { venueId: id, id: { notIn: keep } } });
        for (const [position, { id: hallId, name, capacity }] of halls.entries()) {
          if (hallId) await tx.hall.update({ where: { id: hallId }, data: { name, capacity, position } });
          else await tx.hall.create({ data: { venueId: id, name, capacity, position } });
        }
        await tx.venue.update({ where: { id }, data: { ...input, searchText: searchText(input.name, input.address) } });
        const summary = (name: string, address: string, list: string[]) => ({ name, address, halls: list });
        await this.record(tx, actor, 'venue.updated', 'venue', id, summary(az(before.name), az(before.address), before.halls.map((hall) => az(hall.name))), summary(input.name.az, input.address.az, halls.map((hall) => hall.name.az)));
      })
      .catch(explain({ reference: 'Silinən zalda tədbir var. Əvvəl həmin tədbirin zalını dəyiş' }));
  }

  async remove(actor: Actor, id: string) {
    await this.prisma
      .$transaction(async (tx) => {
        const found = await tx.venue.findUnique({ where: { id }, include: { halls: true } });
        if (!found) throw notFound();
        const { halls, ...row } = found;
        await toTrash(tx, actor, az(row.name), { type: 'venue', row, halls });
        await tx.venue.delete({ where: { id } });
        await this.record(tx, actor, 'venue.deleted', 'venue', id, { name: az(row.name) });
      })
      .catch(explain({ reference: 'Bu məkanda tədbir var, silinmir' }));
  }

  async listTypes(): Promise<AdminType[]> {
    const rows = await this.prisma.eventType.findMany({ include: { _count: { select: { events: true } } }, orderBy: [{ position: 'asc' }, { slug: 'asc' }] });
    return rows.map((row) => ({ id: row.id, slug: row.slug, name: read<Localized>(row.name), events: row._count.events }));
  }

  async createType(actor: Actor, name: Localized) {
    const slug = await freeSlug(slugify(name.az), 'tip', async (value) => (await this.prisma.eventType.count({ where: { slug: value } })) > 0);
    return this.prisma
      .$transaction(async (tx) => {
        const { _max } = await tx.eventType.aggregate({ _max: { position: true } });
        const row = await tx.eventType.create({ data: { slug, name, searchText: searchText(name), position: (_max.position ?? 0) + 1 } });
        await this.record(tx, actor, 'type.created', 'type', row.id, undefined, { name: name.az });
        return { id: row.id };
      })
      .catch(explain({ unique: ['name.az', 'Bu adda tip artıq var'] }));
  }

  async updateType(actor: Actor, id: string, name: Localized) {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.eventType.findUnique({ where: { id } });
      if (!before) throw notFound();
      await tx.eventType.update({ where: { id }, data: { name, searchText: searchText(name) } });
      await this.record(tx, actor, 'type.updated', 'type', id, { name: az(before.name) }, { name: name.az });
    });
  }

  async removeType(actor: Actor, id: string) {
    await this.prisma
      .$transaction(async (tx) => {
        const row = await tx.eventType.findUnique({ where: { id } });
        if (!row) throw notFound();
        await tx.eventType.delete({ where: { id } });
        await this.record(tx, actor, 'type.deleted', 'type', id, { name: az(row.name) });
      })
      .catch(explain({ reference: 'Bu tipdə tədbir var, silinmir' }));
  }

  private record(tx: Prisma.TransactionClient, actor: Actor, action: AuditAction, type: 'venue' | 'type', id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type, id }, before, after }, tx);
  }
}
