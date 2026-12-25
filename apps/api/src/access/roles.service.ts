import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { DEFAULT_PERMISSIONS, type Permission, type Role, type RoleRow, ROLES, STAFF_ROLES } from '@sehne/shared';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Actor } from './actor.js';

/** Çatışmayan rolları yaradır. Mövcud rolun icazələrinə toxunmur, onları super admin idarə edir. */
export async function ensureRoles(prisma: PrismaClient) {
  await prisma.role.createMany({ data: ROLES.map((key) => ({ key, permissions: [...DEFAULT_PERMISSIONS[key]] })), skipDuplicates: true });
}

@Injectable()
export class RolesService implements OnApplicationBootstrap {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap() {
    return ensureRoles(this.prisma);
  }

  async list(): Promise<RoleRow[]> {
    const rows = await this.prisma.role.findMany({ include: { _count: { select: { users: true } } } });
    return ROLES.flatMap((key) => {
      const row = rows.find((item) => item.key === key);
      return row ? [{ key, permissions: row.permissions as Permission[], users: row._count.users, editable: STAFF_ROLES.includes(key) }] : [];
    });
  }

  async setPermissions(actor: Actor, key: string, permissions: Permission[]) {
    if (!(ROLES as readonly string[]).includes(key)) throw notFound();
    if (!STAFF_ROLES.includes(key as Role)) throw fail(409, 'ROLE_FIXED', 'Bu rolun icazələri dəyişmir');
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.role.findUniqueOrThrow({ where: { key } });
      await tx.role.update({ where: { key }, data: { permissions } });
      await this.audit.write({ action: 'role.permissions_changed', actorId: actor.id, ip: actor.ip, target: { type: 'role', id: key }, before: before.permissions, after: permissions }, tx);
    });
  }
}
