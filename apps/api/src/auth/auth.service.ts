import { Inject, Injectable, Logger } from '@nestjs/common';
import { type DeviceSession, type Me, needsMfa } from '@sehne/shared';
import type { Request, Response } from 'express';
import { type Actor, actorAreas } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LinkService } from './link.service.js';
import { MFA_OFF, MfaService } from './mfa.service.js';
import { checkPassword, hashPassword } from './password.js';
import { SessionService } from './session.service.js';

const wrongPassword = (field: string) => fail(400, 'PASSWORD_WRONG', 'Şifrə düzgün deyil', { [field]: 'Şifrə düzgün deyil' });

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(MfaService) private readonly mfa: MfaService,
    @Inject(LinkService) private readonly links: LinkService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  async login(input: { email: string; password: string }, request: Request, response: Response) {
    const ip = request.ip ?? '';
    await this.limits.hit('login-ip', ip, 60, 15);
    await this.limits.hit('login', `${ip}|${input.email}`, 8, 15);
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const target = user && { type: 'user' as const, id: user.id };
    if (!(await checkPassword(user?.passwordHash, input.password))) {
      if (target) await this.audit.write({ action: 'auth.login_failed', actorId: null, ip, target });
      throw fail(401, 'LOGIN_FAILED', 'E-poçt və ya şifrə düzgün deyil');
    }
    // Yalnız düzgün şifrədən sonra deyilir, kənar adam blokdan xəbər tutmur.
    if (user!.blockedAt) throw fail(403, 'ACCOUNT_BLOCKED', 'Hesabın bağlanıb. Kursun və ya saytın administratoru ilə əlaqə saxla');
    const mfaPending = user!.mfaEnabledAt !== null;
    await this.sessions.start(user!.id, mfaPending, request, response);
    await this.limits.clear('login', `${ip}|${input.email}`);
    if (!mfaPending) await this.recordLogin(user!.id, ip);
    return { state: mfaPending ? ('mfa' as const) : ('ready' as const) };
  }

  async passMfa(actor: Actor, code: string, response: Response) {
    await this.mfa.verify(actor.id, code);
    await this.sessions.completeMfa(actor.sessionId, response);
    await this.recordLogin(actor.id, actor.ip);
  }

  private async recordLogin(userId: string, ip: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    await this.audit.write({ action: 'auth.login', actorId: userId, ip, target: { type: 'user', id: userId } });
  }

  me(actor: Actor): Me {
    // Kod yazılana qədər şəxsi məlumat göstərilmir.
    const pending = actor.state === 'mfa';
    return {
      state: actor.state,
      id: pending ? '' : actor.id,
      name: pending ? '' : actor.name,
      email: pending ? '' : actor.email,
      roles: pending ? [] : actor.roles,
      areas: pending ? [] : actorAreas(actor),
      permissions: pending ? [] : [...actor.permissions],
      mfaEnabled: actor.mfaEnabled,
      mfaRequired: this.env.MFA_ENFORCED && needsMfa(actor.roles),
      viewer: actor.viewer && { name: actor.viewer.name },
    };
  }

  async forgot(email: string, ip: string) {
    await this.limits.hit('forgot-ip', ip, 20, 60);
    // Limit və hesabın olub-olmaması cavabda bilinmir, iş arxada gedir.
    void this.sendReset(email).catch((error: unknown) => this.logger.warn(`Bərpa məktubu göndərilmədi: ${error instanceof Error ? error.message : 'naməlum'}`));
  }

  private async sendReset(email: string) {
    await this.limits.hit('forgot', email, 3, 60);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.blockedAt) return;
    const kind = user.passwordHash ? 'RESET' : 'INVITE';
    await this.mail.sendLink(kind, user, await this.links.create(user.id, kind));
  }

  async inspectLink(token: string, ip: string) {
    await this.limits.hit('link', ip, 40, 15);
    return this.links.inspect(token);
  }

  async setPassword(token: string, password: string, ip: string) {
    await this.limits.hit('link', ip, 40, 15);
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.links.consume(token, tx);
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const now = new Date();
      // Link poçta gəlib, deməli ünvan təsdiqlənir.
      await tx.user.update({ where: { id: userId }, data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? now } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.write({ action: 'auth.password_set', actorId: userId, ip, target: { type: 'user', id: userId } }, tx);
    });
  }

  async changePassword(actor: Actor, current: string, password: string) {
    await this.requirePassword(actor, current, 'current');
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: actor.id }, data: { passwordHash } });
      await tx.session.updateMany({ where: { userId: actor.id, id: { not: actor.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.authToken.updateMany({ where: { userId: actor.id, usedAt: null }, data: { usedAt: new Date() } });
      await this.audit.write({ action: 'auth.password_changed', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: actor.id } }, tx);
    });
  }

  async disableMfa(actor: Actor, password: string) {
    if (this.env.MFA_ENFORCED && needsMfa(actor.roles)) throw fail(409, 'MFA_MANDATORY', 'Sənin rolunda iki mərhələli giriş məcburidir');
    await this.requirePassword(actor, password, 'password');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: actor.id }, data: MFA_OFF });
      await tx.recoveryCode.deleteMany({ where: { userId: actor.id } });
      await this.audit.write({ action: 'auth.mfa_disabled', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: actor.id } }, tx);
    });
  }

  private async requirePassword(actor: Actor, password: string, field: string) {
    await this.limits.hit('confirm', actor.id, 8, 15);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await checkPassword(user.passwordHash, password))) throw wrongPassword(field);
    await this.limits.clear('confirm', actor.id);
  }

  async listSessions(actor: Actor): Promise<DeviceSession[]> {
    const rows = await this.prisma.session.findMany({ where: { userId: actor.id, revokedAt: null, mfaPending: false, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' } });
    return rows.map((row) => ({ id: row.id, userAgent: row.userAgent, ip: row.ip, createdAt: row.createdAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(), current: row.id === actor.sessionId }));
  }

  async revokeSession(actor: Actor, id: string) {
    const done = await this.prisma.session.updateMany({ where: { id, userId: actor.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!done.count) throw notFound();
  }

  async revokeOthers(actor: Actor) {
    await this.prisma.session.updateMany({ where: { userId: actor.id, id: { not: actor.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
