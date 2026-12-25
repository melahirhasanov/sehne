import { Inject, Injectable, Logger } from '@nestjs/common';
import { type AuditAction, areaOf, type Overview, type Paged, type PersonRef, type Role, ROLES, type UserDetail, type UserImportResult, type UserRow, type UserStatus } from '@sehne/shared';
import { type Actor, canManageAll, isAdmin } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { LinkService } from '../auth/link.service.js';
import { MFA_OFF } from '../auth/mfa.service.js';
import { fail, forbidden, notFound } from '../common/fail.js';
import { Prisma } from '../generated/prisma/client.js';
import { explain } from '../events/slug.js';
import { readUsers } from './user-import.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAGE_SIZE = 20;
const withRoles = { roles: true } satisfies Prisma.UserInclude;
type UserWithRoles = Prisma.UserGetPayload<{ include: typeof withRoles }>;
type Tx = Prisma.TransactionClient;

const rolesOf = (user: UserWithRoles) => ROLES.filter((role) => user.roles.some((item) => item.roleKey === role));
const statusOf = (user: UserWithRoles): UserStatus => (user.blockedAt ? 'blocked' : user.passwordHash ? 'active' : 'invited');
const toRow = (user: UserWithRoles): UserRow => ({ id: user.id, name: user.name, email: user.email, roles: rolesOf(user), status: statusOf(user), lastLoginAt: user.lastLoginAt?.toISOString() ?? null });
const STATUS_WHERE: Record<UserStatus, Prisma.UserWhereInput> = {
  active: { blockedAt: null, passwordHash: { not: null } },
  invited: { blockedAt: null, passwordHash: null },
  blocked: { blockedAt: { not: null } },
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LinkService) private readonly links: LinkService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  /** Admin olmayan işçi digər işçilərin məlumatını görmür. */
  private visible(actor: Actor): Prisma.UserWhereInput {
    if (isAdmin(actor)) return {};
    return { roles: { some: {}, none: { roleKey: { in: ROLES.filter((role) => areaOf(role) === 'admin') } } } };
  }

  async overview(actor: Actor): Promise<Overview> {
    const visible = this.visible(actor);
    const count = (where: Prisma.UserWhereInput) => this.prisma.user.count({ where: { AND: [visible, where] } });
    const [active, invited, blocked, byRole] = await Promise.all([
      count(STATUS_WHERE.active),
      count(STATUS_WHERE.invited),
      count(STATUS_WHERE.blocked),
      this.prisma.userRole.groupBy({ by: ['roleKey'], where: { user: visible }, _count: true }),
    ]);
    return { active, invited, blocked, byRole: ROLES.flatMap((role) => byRole.filter((row) => row.roleKey === role).map((row) => ({ role, users: row._count }))) };
  }

  async list(actor: Actor, query: { q: string; role?: Role; status?: UserStatus; page: number }): Promise<Paged<UserRow>> {
    const where: Prisma.UserWhereInput = {
      AND: [
        this.visible(actor),
        query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { email: { contains: query.q, mode: 'insensitive' } }] } : {},
        query.role ? { roles: { some: { roleKey: query.role } } } : {},
        query.status ? STATUS_WHERE[query.status] : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, include: withRoles, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.user.count({ where }),
    ]);
    return { items: rows.map(toRow), total, page: query.page, pageSize: PAGE_SIZE };
  }

  async detail(actor: Actor, id: string): Promise<UserDetail> {
    const person = { select: { id: true, name: true } };
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id }, this.visible(actor)] },
      include: {
        ...withRoles,
        children: { include: { student: person } },
        parents: { include: { parent: person } },
        _count: { select: { sessions: { where: { revokedAt: null, mfaPending: false, expiresAt: { gt: new Date() } } } } },
      },
    });
    if (!user) throw notFound();
    return {
      ...toRow(user),
      createdAt: user.createdAt.toISOString(),
      mfaEnabled: user.mfaEnabledAt !== null,
      activeSessions: user._count.sessions,
      manageable: user.id !== actor.id && canManageAll(actor, rolesOf(user)),
      children: user.children.map((item) => item.student),
      parents: user.parents.map((item) => item.parent),
    };
  }

  async create(actor: Actor, input: { name: string; email: string; roles: Role[] }) {
    if (!canManageAll(actor, input.roles)) throw forbidden();
    const { user, token } = await this.prisma
      .$transaction(async (tx) => {
        const user = await tx.user.create({ data: { name: input.name, email: input.email, roles: { create: input.roles.map((roleKey) => ({ roleKey })) } } });
        await this.record(tx, actor, 'user.created', user.id, undefined, input);
        return { user, token: await this.links.create(user.id, 'INVITE', tx) };
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw fail(409, 'EMAIL_TAKEN', 'Bu e-poçtla hesab artıq var', { email: 'Bu e-poçtla hesab artıq var' });
        }
        throw error;
      });
    return { id: user.id, mailSent: await this.trySend('INVITE', user, token) };
  }

  /** Əvvəl bütün sətirlər yoxlanır: yarımçıq idxal olmur. Dəvət məktubları növbə ilə gedir. */
  async import(actor: Actor, file: Buffer): Promise<UserImportResult> {
    const { users, errors } = await readUsers(file);
    if (users.some((user) => !canManageAll(actor, [user.role]))) throw forbidden();
    const parents = [...new Set(users.flatMap((user) => user.parent ?? []))];
    const known = await this.prisma.user.findMany({ where: { email: { in: [...users.map((user) => user.email), ...parents] } }, include: withRoles });
    for (const user of users) {
      if (known.some((row) => row.email === user.email)) errors.push({ row: user.row, message: 'Bu e-poçtla hesab artıq var' });
      const inFile = users.some((other) => other.email === user.parent && other.role === 'PARENT');
      const inBase = known.some((row) => row.email === user.parent && rolesOf(row).includes('PARENT'));
      if (user.parent && !inFile && !inBase) errors.push({ row: user.row, message: 'Valideyn tapılmadı. Onu ayrıca sətirdə yaz və ya əvvəlcə hesabını yarat' });
    }
    if (errors.length) return { added: 0, linked: 0, errors: errors.sort((a, b) => a.row - b.row).slice(0, 50) };
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.user.createManyAndReturn({ data: users.map(({ name, email }) => ({ name, email })) });
        const idOf = new Map([...known, ...rows].map((row) => [row.email, row.id]));
        await tx.userRole.createMany({ data: users.map((user) => ({ userId: idOf.get(user.email)!, roleKey: user.role })) });
        const links = users.flatMap((user) => (user.parent ? [{ parentId: idOf.get(user.parent)!, studentId: idOf.get(user.email)! }] : []));
        await tx.parentStudent.createMany({ data: links });
        await tx.mailJob.createMany({ data: rows.map((row) => ({ kind: 'invite', data: { userId: row.id } })) });
        await this.audit.write({ action: 'user.imported', actorId: actor.id, ip: actor.ip, after: { added: rows.length, linked: links.length } }, tx);
        return { added: rows.length, linked: links.length, errors: [] };
      },
      { timeout: 30_000 },
    ).catch(explain({ unique: ['email', 'Bu e-poçtlardan biri ilə hesab indicə yaradıldı. Yenidən yoxla'] }));
  }

  async rename(actor: Actor, id: string, name: string) {
    await this.change(actor, id, async (tx, user) => {
      await tx.user.update({ where: { id }, data: { name } });
      await this.record(tx, actor, 'user.updated', id, { name: user.name }, { name });
    });
  }

  async setRoles(actor: Actor, id: string, roles: Role[]) {
    if (!canManageAll(actor, roles)) throw forbidden();
    await this.change(actor, id, async (tx, user) => {
      const before = rolesOf(user);
      if (before.includes('SUPER_ADMIN') && !roles.includes('SUPER_ADMIN')) await this.keepSuperAdmin(tx, id);
      await tx.userRole.deleteMany({ where: { userId: id, roleKey: { notIn: roles } } });
      await tx.userRole.createMany({ data: roles.map((roleKey) => ({ userId: id, roleKey })), skipDuplicates: true });
      // Rolu gedən şəxsin valideyn-övlad bağlantısı da qalmamalıdır.
      if (!roles.includes('PARENT')) await tx.parentStudent.deleteMany({ where: { parentId: id } });
      if (!roles.includes('STUDENT')) await tx.parentStudent.deleteMany({ where: { studentId: id } });
      await this.record(tx, actor, 'user.roles_changed', id, before, roles);
    });
  }

  async setChildren(actor: Actor, id: string, studentIds: string[]) {
    const unique = [...new Set(studentIds)];
    await this.change(actor, id, async (tx, user) => {
      if (!rolesOf(user).includes('PARENT')) throw fail(409, 'NOT_PARENT', 'Övlad yalnız valideyn hesabına bağlanır');
      const students = await tx.user.count({ where: { id: { in: unique }, roles: { some: { roleKey: 'STUDENT' } } } });
      if (students !== unique.length) throw fail(400, 'NOT_STUDENT', 'Seçilənlərin hamısı şagird olmalıdır');
      const before = (await tx.parentStudent.findMany({ where: { parentId: id } })).map((item) => item.studentId);
      await tx.parentStudent.deleteMany({ where: { parentId: id } });
      await tx.parentStudent.createMany({ data: unique.map((studentId) => ({ parentId: id, studentId })) });
      await this.record(tx, actor, 'user.children_changed', id, before, unique);
    });
  }

  async block(actor: Actor, id: string) {
    await this.change(actor, id, async (tx, user) => {
      if (user.blockedAt) return;
      if (rolesOf(user).includes('SUPER_ADMIN')) await this.keepSuperAdmin(tx, id);
      const now = new Date();
      await tx.user.update({ where: { id }, data: { blockedAt: now } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      await this.record(tx, actor, 'user.blocked', id);
    });
  }

  async unblock(actor: Actor, id: string) {
    await this.change(actor, id, async (tx, user) => {
      if (!user.blockedAt) return;
      await tx.user.update({ where: { id }, data: { blockedAt: null } });
      await this.record(tx, actor, 'user.unblocked', id);
    });
  }

  /** Dəvət və ya bərpa linki yalnız istifadəçinin poçtuna gedir, admin linki görmür. */
  async sendLink(actor: Actor, id: string) {
    const { user, kind, token } = await this.change(actor, id, async (tx, user) => {
      if (user.blockedAt) throw fail(409, 'ACCOUNT_BLOCKED', 'Əvvəlcə hesabın blokunu aç');
      const kind = user.passwordHash ? ('RESET' as const) : ('INVITE' as const);
      await this.record(tx, actor, 'user.link_sent', id, undefined, { kind });
      return { user, kind, token: await this.links.create(id, kind, tx) };
    });
    if (!(await this.trySend(kind, user, token))) throw fail(502, 'MAIL_FAILED', 'Məktub göndərilmədi. Bir az sonra yenidən yoxla');
  }

  async revokeSessions(actor: Actor, id: string) {
    await this.change(actor, id, async (tx) => {
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.record(tx, actor, 'user.sessions_revoked', id);
    });
  }

  async resetMfa(actor: Actor, id: string) {
    await this.change(actor, id, async (tx) => {
      await tx.user.update({ where: { id }, data: MFA_OFF });
      await tx.recoveryCode.deleteMany({ where: { userId: id } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.record(tx, actor, 'user.mfa_reset', id);
    });
  }

  async childrenOf(parentId: string): Promise<PersonRef[]> {
    const rows = await this.prisma.parentStudent.findMany({ where: { parentId }, include: { student: { select: { id: true, name: true } } }, orderBy: { student: { name: 'asc' } } });
    return rows.map((row) => row.student);
  }

  /** Bütün dəyişikliklərin ortaq yolu: sətir kilidlənir, sonra hədəfin rolları tranzaksiya içində yoxlanır. */
  private change<T>(actor: Actor, id: string, work: (tx: Tx, user: UserWithRoles) => Promise<T>): Promise<T> {
    if (id === actor.id) throw fail(409, 'OWN_ACCOUNT', 'Öz hesabını buradan dəyişə bilməzsən');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const user = await tx.user.findFirst({ where: { AND: [{ id }, this.visible(actor)] }, include: withRoles });
      if (!user) throw notFound();
      if (!canManageAll(actor, rolesOf(user))) throw forbidden();
      return work(tx, user);
    });
  }

  /** İki super admin eyni anda bir-birini bağlasa belə, biri qalmalıdır. */
  private async keepSuperAdmin(tx: Tx, leavingId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('super-admin'))`;
    const others = await tx.user.count({ where: { id: { not: leavingId }, blockedAt: null, passwordHash: { not: null }, roles: { some: { roleKey: 'SUPER_ADMIN' } } } });
    if (!others) throw fail(409, 'LAST_SUPER_ADMIN', 'Sonuncu super admini bağlamaq və ya rolunu almaq olmaz');
  }

  private record(tx: Tx, actor: Actor, action: AuditAction, id: string, before?: Prisma.InputJsonValue, after?: Prisma.InputJsonValue) {
    return this.audit.write({ action, actorId: actor.id, ip: actor.ip, target: { type: 'user', id }, before, after }, tx);
  }

  private async trySend(kind: 'INVITE' | 'RESET', user: { name: string; email: string }, token: string): Promise<boolean> {
    try {
      await this.mail.sendLink(kind, user, token);
      return true;
    } catch (error) {
      this.logger.error(`Məktub göndərilmədi: ${error instanceof Error ? error.message : 'naməlum'}`);
      return false;
    }
  }
}
