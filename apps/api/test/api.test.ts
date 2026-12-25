import 'reflect-metadata';
import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { healthSchema } from '@sehne/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { setupApp } from '../src/app.setup.js';
import { ZodPipe } from '../src/common/zod.pipe.js';
import { loadEnv } from '../src/config/env.js';
import { HealthController } from '../src/health/health.controller.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

@Controller('probe')
class ProbeController {
  @Get('crash')
  crash() {
    throw new Error('gizli baza parolu');
  }

  @Post()
  create(@Body(new ZodPipe(z.object({ name: z.string().min(2, 'Ən azı 2 hərf yaz') }))) body: { name: string }) {
    return body;
  }
}

const env = loadEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgres://x', AUTH_SECRET: 'x'.repeat(32), TICKET_SECRET: 'x'.repeat(32) });
const queryRaw = vi.fn();
let app: NestExpressApplication;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [HealthController, ProbeController],
    providers: [{ provide: PrismaService, useValue: { $queryRaw: queryRaw } }],
  }).setLogger(false as never).compile();
  app = module.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  setupApp(app, env);
  await app.init();
});
afterAll(() => app.close());

describe('health', () => {
  it('baza işləyəndə 200 qaytarır', async () => {
    queryRaw.mockResolvedValueOnce([1]);
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(healthSchema.parse(res.body)).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('baza düşəndə 503 qaytarır', async () => {
    queryRaw.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
    expect(res.body).toMatchObject({ status: 'degraded', database: 'down' });
  });
});

describe('xəta formatı', () => {
  it('404', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/yoxdur').expect(404);
    expect(res.body).toEqual({ code: 'NOT_FOUND', message: 'Axtardığın məlumat tapılmadı' });
  });

  it('sahə xətalarını qaytarır', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/probe').set('Origin', env.WEB_ORIGIN).send({ name: 'a' }).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', fields: { name: 'Ən azı 2 hərf yaz' } });
  });

  it('daxili xətanın mətnini gizlədir', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/probe/crash').expect(500);
    expect(JSON.stringify(res.body)).not.toContain('parolu');
  });
});

describe('serverin qorunması', () => {
  it('başqa saytdan və ya mənbəsiz gələn dəyişiklik sorğusunu rədd edir', async () => {
    const send = () => request(app.getHttpServer()).post('/api/v1/probe').send({ name: 'Aysel' });
    await send().expect(403);
    await send().set('Origin', 'https://pis.example').expect(403);
    await send().set('Origin', env.WEB_ORIGIN).expect(201);
  });

  it('serverdə məktubsuz və iki mərhələli girişsiz qalxmır', () => {
    const base = { NODE_ENV: 'production', TICKET_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgres://x', AUTH_SECRET: 'x'.repeat(32), WEB_ORIGIN: 'https://sehne.test' };
    expect(() => loadEnv(base)).toThrow(/SMTP_URL/);
    expect(() => loadEnv({ ...base, SMTP_URL: 'smtps://mail.test', MFA_ENFORCED: 'false' })).toThrow(/MFA_ENFORCED/);
    expect(loadEnv({ ...base, SMTP_URL: 'smtps://mail.test' }).MFA_ENFORCED).toBe(true);
  });
});

describe('env', () => {
  it('səhv dəyərdə yalnız adı göstərir', () => {
    expect(() => loadEnv({ DATABASE_URL: 'mysql://sirr' })).toThrow(/DATABASE_URL/);
    expect(() => loadEnv({ DATABASE_URL: 'mysql://sirr' })).not.toThrow(/sirr/);
  });
});
