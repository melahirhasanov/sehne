import { Inject, Injectable } from '@nestjs/common';
import { randomToken, sha256 } from '../common/crypto.js';
import { fail } from '../common/fail.js';
import type { AuthTokenKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const HOUR = 3_600_000;
const TTL: Record<AuthTokenKind, number> = { INVITE: 7 * 24 * HOUR, RESET: HOUR };
const badLink = () => fail(410, 'LINK_EXPIRED', 'Linkin vaxtı bitib və ya artıq istifadə olunub. Yenisini istə');

/** Dəvət və şifrə bərpası linkləri. Bazada yalnız heş saxlanır. */
@Injectable()
export class LinkService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Yeni link yarananda əvvəlkilər etibarsız olur. */
  async create(userId: string, kind: AuthTokenKind, tx: Prisma.TransactionClient = this.prisma): Promise<string> {
    const token = randomToken();
    await tx.authToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.authToken.create({ data: { userId, kind, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL[kind]) } });
    return token;
  }

  async inspect(token: string) {
    const row = await this.prisma.authToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt <= new Date() || row.user.blockedAt) throw badLink();
    return { kind: row.kind, name: row.user.name, email: row.user.email };
  }

  /** Linki bir dəfəlik işlədir. Eyni anda iki sorğu gəlsə, yalnız biri keçir. */
  async consume(token: string, tx: Prisma.TransactionClient): Promise<string> {
    const tokenHash = sha256(token);
    const now = new Date();
    const used = await tx.authToken.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now }, user: { blockedAt: null } }, data: { usedAt: now } });
    if (!used.count) throw badLink();
    return (await tx.authToken.findUniqueOrThrow({ where: { tokenHash } })).userId;
  }
}
