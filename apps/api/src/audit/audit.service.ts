import { Inject, Injectable } from '@nestjs/common';
import type { AuditAction, AuditRow, Localized, Paged } from '@sehne/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type AuditEntry = {
  action: AuditAction;
  actorId: string | null;
  ip: string;
  target?: { type: 'user' | 'role' | 'event' | 'guest' | 'venue' | 'type' | 'order' | 'promo' | 'request' | 'course' | 'group' | 'certificate' | 'meeting' | 'invoice' | 'page' | 'site' | 'application' | 'trash' | 'broadcast'; id: string };
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};
const PAGE_SIZE = 30;
/** Silinmiş qonağın və ya məkanın adı yalnız jurnalın özündə qalır. */
const nameIn = (before: Prisma.JsonValue): string | undefined => (before && typeof before === 'object' && !Array.isArray(before) && typeof (before.name ?? before.code) === 'string' ? String(before.name ?? before.code) : undefined);

@Injectable()
export class AuditService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Dəyişiklik və qeyd eyni tranzaksiyada yazılır: biri olmadan digəri qalmır. */
  async write(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma) {
    const { target, ...data } = entry;
    await tx.auditLog.create({ data: { ...data, targetType: target?.type, targetId: target?.id } });
  }

  async list(query: { action?: AuditAction; userId?: string; page: number }): Promise<Paged<AuditRow>> {
    const where: Prisma.AuditLogWhereInput = {
      action: query.action,
      ...(query.userId && { OR: [{ actorId: query.userId }, { targetId: query.userId }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { actor: { select: { id: true, name: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const names = await this.names(rows);
    return {
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
      items: rows.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        action: row.action as AuditAction,
        actor: row.actor,
        target: row.targetId && (names.get(row.targetId) ?? nameIn(row.before) ?? row.targetId),
        before: row.before,
        after: row.after,
        ip: row.ip,
      })),
    };
  }

  private async names(rows: { targetType: string | null; targetId: string | null }[]): Promise<Map<string, string>> {
    const of = (type: string) => ({ where: { id: { in: rows.flatMap((row) => (row.targetType === type && row.targetId ? [row.targetId] : [])) } } });
    const [users, events, guests, venues, types, orders, promos, requests, courses, groups] = await Promise.all([
      this.prisma.user.findMany({ ...of('user'), select: { id: true, name: true } }),
      this.prisma.event.findMany({ ...of('event'), select: { id: true, title: true } }),
      this.prisma.speaker.findMany({ ...of('guest'), select: { id: true, name: true } }),
      this.prisma.venue.findMany({ ...of('venue'), select: { id: true, name: true } }),
      this.prisma.eventType.findMany({ ...of('type'), select: { id: true, name: true } }),
      this.prisma.order.findMany({ ...of('order'), select: { id: true, number: true } }),
      this.prisma.promoCode.findMany({ ...of('promo'), select: { id: true, code: true } }),
      this.prisma.eventRequest.findMany({ ...of('request'), select: { id: true, name: true } }),
      this.prisma.course.findMany({ ...of('course'), select: { id: true, name: true } }),
      this.prisma.courseGroup.findMany({ ...of('group'), select: { id: true, name: true, course: { select: { name: true } } } }),
    ]);
    const local = (value: Prisma.JsonValue) => (value as Localized).az;
    return new Map<string, string>([
      ...[...users, ...requests, ...courses].map((row) => [row.id, row.name] as const),
      ...groups.map((row) => [row.id, `${row.course.name}, ${row.name}`] as const),
      ...orders.map((row) => [row.id, row.number] as const),
      ...promos.map((row) => [row.id, row.code] as const),
      ...events.map((row) => [row.id, local(row.title)] as const),
      ...[...guests, ...venues, ...types].map((row) => [row.id, local(row.name)] as const),
    ]);
  }
}
