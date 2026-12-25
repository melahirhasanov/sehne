import { Inject, Injectable } from '@nestjs/common';
import type { Permission, TrashRow, TrashType } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, forbidden, notFound } from '../common/fail.js';
import { EventsService } from '../events/events.service.js';
import { az } from '../events/json.js';
import { explain } from '../events/slug.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TrashData } from './trash.js';

const KEEP = 30 * 86_400_000;
const NEEDS: Record<TrashType, Permission> = { event: 'event.delete', guest: 'guest.edit', venue: 'venue.edit', promo: 'ticket.edit', page: 'content.edit' };
const until = (at: Date) => new Date(at.getTime() + KEEP).toISOString();

/** Silinən hər şey 30 gün burada qalır. Hər işçi yalnız silə bildiyi növü görür. */
@Injectable()
export class TrashService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<TrashRow[]> {
    const types = (Object.keys(NEEDS) as TrashType[]).filter((type) => actor.permissions.has(NEEDS[type]));
    const [rows, events] = await Promise.all([
      this.prisma.trashItem.findMany({ where: { type: { in: types }, deletedAt: { gt: new Date(Date.now() - KEEP) } }, orderBy: { deletedAt: 'desc' }, take: 300 }),
      types.includes('event') ? this.prisma.event.findMany({ where: { deletedAt: { gt: new Date(Date.now() - KEEP) } }, orderBy: { deletedAt: 'desc' }, take: 300 }) : [],
    ]);
    const authors = new Map((await this.prisma.auditLog.findMany({ where: { action: 'event.deleted', targetId: { in: events.map((row) => row.id) } }, include: { actor: true }, orderBy: { at: 'asc' } })).map((row) => [row.targetId, row.actor?.name ?? '']));
    return [
      ...rows.map((row) => ({ id: row.id, type: row.type as TrashType, name: row.name, author: row.author, deletedAt: row.deletedAt.toISOString(), until: until(row.deletedAt) })),
      ...events.map((row) => ({ id: row.id, type: 'event' as const, name: az(row.title), author: authors.get(row.id) ?? '', deletedAt: row.deletedAt!.toISOString(), until: until(row.deletedAt!) })),
    ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  async restore(actor: Actor, type: string, id: string) {
    const need = NEEDS[type as TrashType];
    if (!need) throw notFound();
    if (!actor.permissions.has(need)) throw forbidden();
    if (type === 'event') return this.events.restore(actor, id);
    await this.prisma
      .$transaction(async (tx) => {
        const row = await tx.trashItem.findFirst({ where: { id, type } });
        if (!row) throw notFound();
        await tx.trashItem.delete({ where: { id } });
        await put(tx, row.data as unknown as TrashData);
        await this.audit.write({ action: 'trash.restored', actorId: actor.id, ip: actor.ip, target: { type: 'trash', id }, before: { name: row.name } }, tx);
      })
      .catch(explain({ unique: ['id', 'Eyni ünvanda və ya kodda başqası artıq var. Əvvəl onu dəyiş, sonra bərpa et'], reference: 'Bağlı olduğu tədbir artıq yoxdur, bərpa olunmur' }));
  }

  async sweep() {
    await this.prisma.trashItem.deleteMany({ where: { deletedAt: { lt: new Date(Date.now() - KEEP) } } });
  }
}

/** Json-dan sətri olduğu kimi geri yazır. Tarixlər ISO mətnidir, Prisma onları qəbul edir. */
async function put(tx: Prisma.TransactionClient, data: TrashData) {
  if (data.type === 'guest') {
    const photo = data.row.photoId && (await tx.mediaFile.count({ where: { id: data.row.photoId } }));
    await tx.speaker.create({ data: { ...data.row, photoId: photo ? data.row.photoId : null } as unknown as Prisma.SpeakerUncheckedCreateInput });
    if (data.private) await tx.speakerPrivate.create({ data: data.private as unknown as Prisma.SpeakerPrivateUncheckedCreateInput });
  } else if (data.type === 'venue') {
    await tx.venue.create({ data: data.row as unknown as Prisma.VenueUncheckedCreateInput });
    await tx.hall.createMany({ data: data.halls as unknown as Prisma.HallCreateManyInput[] });
  } else if (data.type === 'promo') await tx.promoCode.create({ data: data.row as unknown as Prisma.PromoCodeUncheckedCreateInput });
  else if (data.type === 'page') await tx.page.create({ data: data.row as unknown as Prisma.PageCreateInput });
  else throw fail(409, 'NOT_RESTORABLE', 'Bu bərpa olunmur');
}
