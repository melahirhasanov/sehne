import { Inject, Injectable } from '@nestjs/common';
import { areasOf, type Role } from '@sehne/shared';
import type { Request, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { ACTOR_INCLUDE, type Actor, isLive, toActor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MINUTE = 60_000;
const ACCESS_TTL = 10 * MINUTE;
const SESSION_TTL = 30 * 24 * 60 * MINUTE;
const PENDING_TTL = 10 * MINUTE;
const VIEW_TTL = 30 * MINUTE;
/** İki tab eyni anda yeniləyəndə köhnə açar qısa müddət qəbul olunur. */
const ROTATION_GRACE = 15_000;
export const ACCESS_COOKIE = 'at';
export const REFRESH_COOKIE = 'rt';
const REFRESH_PATH = '/api/v1/auth';

const cookie = (request: Request, name: string): string | undefined => {
  const value: unknown = request.cookies?.[name];
  return typeof value === 'string' ? value : undefined;
};

/** İşçinin hesabına baxmaq olmur: onun icazələri ilə başqa məlumat açılardı. */
const canView = (actor: Actor, user: { blockedAt: Date | null; roles: { roleKey: string }[] }) => {
  const roles = user.roles.map((item) => item.roleKey as Role);
  return actor.state === 'ready' && actor.permissions.has('user.view_as') && !user.blockedAt && roles.length > 0 && !areasOf(roles).includes('admin');
};

@Injectable()
export class SessionService {
  private readonly key: Uint8Array;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.key = new TextEncoder().encode(env.AUTH_SECRET);
  }

  async start(userId: string, mfaPending: boolean, request: Request, response: Response) {
    const refresh = randomToken();
    const session = await this.prisma.session.create({
      data: {
        userId,
        mfaPending,
        refreshHash: sha256(refresh),
        userAgent: (request.get('user-agent') ?? '').slice(0, 300),
        ip: request.ip ?? '',
        expiresAt: new Date(Date.now() + (mfaPending ? PENDING_TTL : SESSION_TTL)),
      },
    });
    await this.setAccess(response, session.id);
    this.setRefresh(response, refresh, session.expiresAt);
  }

  /** Təsdiq kodundan sonra açar dəyişir: əvvəlki yarımçıq girişin açarı artıq işləmir. */
  async completeMfa(sessionId: string, response: Response) {
    const refresh = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL);
    await this.prisma.session.update({ where: { id: sessionId }, data: { mfaPending: false, refreshHash: sha256(refresh), previousHash: null, rotatedAt: new Date(), expiresAt } });
    await this.setAccess(response, sessionId);
    this.setRefresh(response, refresh, expiresAt);
  }

  /** Hər sorğuda bazaya baxılır ki, blok və rol dəyişikliyi dərhal işləsin. */
  async authenticate(request: Request): Promise<Actor | null> {
    const token = cookie(request, ACCESS_COOKIE);
    if (!token) return null;
    const sessionId = await jwtVerify(token, this.key, { algorithms: ['HS256'], audience: 'access' }).then(
      ({ payload }) => payload.sub,
      () => undefined,
    );
    if (!sessionId) return null;
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, include: ACTOR_INCLUDE });
    if (!session || !isLive(session)) return null;
    const actor = toActor(session, request.ip ?? '', this.env.MFA_ENFORCED);
    return session.viewAsId && session.viewAsUntil! > new Date() ? ((await this.viewed(session, actor)) ?? actor) : actor;
  }

  /** Baxılan hesab. İcazə hər sorğuda yenidən yoxlanır: admin icazəni itirsə, baxış dərhal bitir. */
  private async viewed(session: { viewAsId: string | null }, actor: Actor): Promise<Actor | null> {
    const user = await this.prisma.user.findUnique({ where: { id: session.viewAsId! }, include: ACTOR_INCLUDE.user.include });
    if (!user || !canView(actor, user)) return null;
    return { ...actor, id: user.id, name: user.name, email: user.email, roles: user.roles.map((item) => item.roleKey as Role), permissions: new Set(), mfaEnabled: user.mfaEnabledAt !== null, state: 'ready', viewer: { id: actor.id, name: actor.name } };
  }

  async viewAs(actor: Actor, userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: true } });
    if (!user) throw notFound();
    if (user.blockedAt) throw fail(409, 'ACCOUNT_BLOCKED', 'Bu hesab bloklanıb');
    if (!canView(actor, user)) throw fail(403, 'NOT_VIEWABLE', 'Yalnız müəllim, şagird və valideyn hesabına baxmaq olur');
    await this.prisma.$transaction(async (tx) => {
      await tx.session.update({ where: { id: actor.sessionId }, data: { viewAsId: userId, viewAsUntil: new Date(Date.now() + VIEW_TTL) } });
      await this.audit.write({ action: 'user.viewed_as', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: userId } }, tx);
    });
  }
  async stopView(sessionId: string) {
    await this.prisma.session.update({ where: { id: sessionId }, data: { viewAsId: null, viewAsUntil: null } });
  }

  async refresh(request: Request, response: Response) {
    const token = cookie(request, REFRESH_COOKIE);
    const expired = () => {
      this.clear(response);
      return fail(401, 'UNAUTHENTICATED', 'Əvvəlcə hesabına daxil ol');
    };
    // Kuki silinmir: bu cavab gecikib təzə girişin üstünə düşə bilər.
    if (!token) throw fail(401, 'UNAUTHENTICATED', 'Əvvəlcə hesabına daxil ol');
    const hash = sha256(token);
    const current = await this.prisma.session.findUnique({ where: { refreshHash: hash }, include: ACTOR_INCLUDE });
    if (current) {
      if (!isLive(current)) throw expired();
      const next = randomToken();
      const now = new Date();
      const rotated = await this.prisma.session.updateMany({
        where: { id: current.id, refreshHash: hash, revokedAt: null },
        data: { refreshHash: sha256(next), previousHash: hash, rotatedAt: now, lastSeenAt: now, ip: request.ip ?? '' },
      });
      // Başqa tab bir an əvvəl yeniləyibsə, yeni açar onun cavabı ilə artıq brauzerdədir.
      if (rotated.count) this.setRefresh(response, next, current.expiresAt);
      await this.setAccess(response, current.id);
      return;
    }
    const reused = await this.prisma.session.findUnique({ where: { previousHash: hash }, include: ACTOR_INCLUDE });
    if (!reused || !isLive(reused)) throw expired();
    if (Date.now() - reused.rotatedAt.getTime() <= ROTATION_GRACE) return this.setAccess(response, reused.id);
    // Köhnə açar yenidən işlədilir, deməli oğurlana bilər: giriş bağlanır.
    await this.prisma.$transaction(async (tx) => {
      await tx.session.update({ where: { id: reused.id }, data: { revokedAt: new Date() } });
      await this.audit.write({ action: 'auth.refresh_reuse', actorId: reused.userId, ip: request.ip ?? '', target: { type: 'user', id: reused.userId } }, tx);
    });
    throw expired();
  }

  async end(request: Request, response: Response) {
    const token = cookie(request, REFRESH_COOKIE);
    const actor = await this.authenticate(request);
    const or = [...(token ? [{ refreshHash: sha256(token) }] : []), ...(actor ? [{ id: actor.sessionId }] : [])];
    if (or.length) await this.prisma.session.updateMany({ where: { OR: or, revokedAt: null }, data: { revokedAt: new Date() } });
    this.clear(response);
  }

  clear(response: Response) {
    response.clearCookie(ACCESS_COOKIE, this.options('/'));
    response.clearCookie(REFRESH_COOKIE, this.options(REFRESH_PATH));
  }

  private async setAccess(response: Response, sessionId: string) {
    const token = await new SignJWT().setProtectedHeader({ alg: 'HS256' }).setSubject(sessionId).setAudience('access').setIssuedAt().setExpirationTime(new Date(Date.now() + ACCESS_TTL)).sign(this.key);
    response.cookie(ACCESS_COOKIE, token, { ...this.options('/'), maxAge: ACCESS_TTL });
  }

  private setRefresh(response: Response, token: string, expires: Date) {
    response.cookie(REFRESH_COOKIE, token, { ...this.options(REFRESH_PATH), expires });
  }

  private options(path: string) {
    return { httpOnly: true, secure: this.env.NODE_ENV === 'production', sameSite: 'lax', path } as const;
  }
}
