import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { loadEnv } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: loadEnv().DATABASE_URL, // Yatmış pulsuz baza (Neon) oyananda bir neçə saniyə çəkir.
      connectionTimeoutMillis: 10_000 }),
      // Satış açılanda çox adam eyni bileti gözləyir: növbədə dayansınlar, xəta almasınlar.
      transactionOptions: { maxWait: 15_000, timeout: 15_000 },
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
