import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { sha256 } from './crypto.js';
import { fail } from './fail.js';

@Injectable()
export class RateLimitService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Cəhdi sayır, limit keçiləndə 429 verir. Açar heşlənir ki, bazada e-poçt və IP qalmasın. */
  async hit(name: string, subject: string, limit: number, minutes: number) {
    const key = sha256(`${name}:${subject}`);
    const [row] = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, now() + make_interval(mins => ${minutes}::int))
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN excluded."resetAt" ELSE "RateLimit"."resetAt" END
      RETURNING "count"`;
    if (row!.count > limit) throw fail(429, 'TOO_MANY_REQUESTS', 'Çox cəhd etdin. Bir neçə dəqiqə gözlə, sonra yenidən yoxla');
  }

  /** Vaxtı keçən sayğaclar və girişlər: IP və cihaz məlumatı lazım olandan artıq saxlanmır. */
  async sweep(now = new Date()) {
    const old = new Date(now.getTime() - 30 * 86_400_000);
    await this.prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
    await this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: old } }] } });
    await this.prisma.authToken.deleteMany({ where: { expiresAt: { lt: old } } });
  }

  async clear(name: string, subject: string) {
    await this.prisma.rateLimit.deleteMany({ where: { key: sha256(`${name}:${subject}`) } });
  }
}
