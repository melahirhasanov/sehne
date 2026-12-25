import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import { toString as qrSvg } from 'qrcode';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { decrypt, encrypt, sha256 } from '../common/crypto.js';
import { fail } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PERIOD = 30;
const totp = (secret: string, label = '') => new TOTP({ issuer: 'Səhnə', label, secret: Secret.fromBase32(secret), period: PERIOD });
const badCode = () => fail(400, 'CODE_INVALID', 'Kod düzgün deyil. Tətbiqdəki yeni kodu yaz', { code: 'Kod düzgün deyil' });
const plain = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');

@Injectable()
export class MfaService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  async setup(actor: Actor) {
    if (actor.mfaEnabled) throw fail(409, 'MFA_ALREADY_ON', 'İki mərhələli giriş artıq qurulub');
    const secret = new Secret({ size: 20 }).base32;
    await this.prisma.user.update({ where: { id: actor.id }, data: { mfaSecret: encrypt(secret, this.env.AUTH_SECRET), mfaLastStep: null } });
    const uri = totp(secret, actor.email).toString();
    return { secret, qr: await qrSvg(uri, { type: 'svg', margin: 2 }) };
  }

  async enable(actor: Actor, code: string): Promise<{ recoveryCodes: string[] }> {
    if (actor.mfaEnabled) throw fail(409, 'MFA_ALREADY_ON', 'İki mərhələli giriş artıq qurulub');
    await this.limits.hit('mfa', actor.id, 8, 15);
    if (!(await this.checkTotp(actor.id, code))) throw badCode();
    const codes = Array.from({ length: 8 }, () => randomBytes(8).toString('hex').replace(/(.{4})(?=.)/g, '$1-'));
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: actor.id }, data: { mfaEnabledAt: new Date() } });
      await tx.recoveryCode.deleteMany({ where: { userId: actor.id } });
      await tx.recoveryCode.createMany({ data: codes.map((item) => ({ userId: actor.id, codeHash: sha256(plain(item)) })) });
      await tx.session.updateMany({ where: { userId: actor.id, id: { not: actor.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.write({ action: 'auth.mfa_enabled', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: actor.id } }, tx);
    });
    return { recoveryCodes: codes };
  }

  /** Tətbiqdəki 6 rəqəm və ya birdəfəlik ehtiyat kodu. */
  async verify(userId: string, code: string) {
    await this.limits.hit('mfa', userId, 8, 15);
    const ok = /^\d{6}$/.test(plain(code)) ? await this.checkTotp(userId, code) : await this.useRecoveryCode(userId, code);
    if (!ok) throw badCode();
    await this.limits.clear('mfa', userId);
  }

  private async checkTotp(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) return false;
    const delta = totp(decrypt(user.mfaSecret, this.env.AUTH_SECRET)).validate({ token: plain(code), window: 1 });
    if (delta === null) return false;
    const step = Math.floor(Date.now() / 1000 / PERIOD) + delta;
    const used = await this.prisma.user.updateMany({ where: { id: userId, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] }, data: { mfaLastStep: step } });
    return used.count === 1;
  }

  private async useRecoveryCode(userId: string, code: string): Promise<boolean> {
    const used = await this.prisma.recoveryCode.updateMany({ where: { userId, codeHash: sha256(plain(code)), usedAt: null }, data: { usedAt: new Date() } });
    return used.count === 1;
  }
}

export const MFA_OFF = { mfaSecret: null, mfaEnabledAt: null, mfaLastStep: null } as const;
