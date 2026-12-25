import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Role } from '@sehne/shared';
import { Secret, TOTP } from 'otpauth';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { hashPassword } from '../src/auth/password.js';
import { ENV, type Env, loadEnv } from '../src/config/env.js';
import { MailService } from '../src/mail/mail.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export const PASSWORD = 'cox-gizli-test-sifresi';
let sequence = 0;

/** Tam tətbiq, real baza. Yalnız poçt əvəzlənir ki, linki testdə oxuyaq. */
export async function startApp(overrides: Partial<Env> = {}) {
  const env = { ...loadEnv(), ...overrides };
  const mails: { kind: string; email: string; token: string }[] = [];
  const letters: { to: string; subject: string; text: string; attachments: { filename: string; content: Buffer }[] }[] = [];
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(MailService)
    .useValue({ sendLink: async (kind: string, to: { email: string }, token: string) => void mails.push({ kind, email: to.email, token }), send: async (letter: (typeof letters)[number]) => void letters.push(letter) })
    .compile();
  const app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
  app.useLogger(false);
  setupApp(app, env);
  await app.init();
  const prisma = app.get(PrismaService);
  const passwordHash = await hashPassword(PASSWORD);

  /** Hər müştərinin öz cookie-si və IP-si var. */
  const client = () => {
    const agent = request.agent(app.getHttpServer());
    const ip = `10.0.${Math.floor(++sequence / 250)}.${(sequence % 250) + 1}`;
    const send = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
      const call = agent[method](`/api/v1${path}`).set('Origin', env.WEB_ORIGIN).set('X-Forwarded-For', ip);
      return body ? call.send(body) : call;
    };
    return {
      send,
      get: (path: string) => send('get', path),
      post: (path: string, body?: object) => send('post', path, body),
      put: (path: string, body?: object) => send('put', path, body),
      login: (email: string, password = PASSWORD) => send('post', '/auth/login', { email, password }),
    };
  };
  const createUser = (...roles: Role[]) =>
    prisma.user.create({ data: { email: `u${process.pid}-${++sequence}@sehne.test`, name: `Test ${roles[0]}`, passwordHash, roles: { create: roles.map((roleKey) => ({ roleKey })) } } });
  const signIn = async (...roles: Role[]) => {
    const user = await createUser(...roles);
    const http = client();
    await http.login(user.email).expect(200);
    return { user, ...http };
  };
  return { app, prisma, mails, letters, client, createUser, signIn };
}

export const totpCode = (secret: string, at = Date.now()) => new TOTP({ secret: Secret.fromBase32(secret) }).generate({ timestamp: at });
export const cookieOf = (response: { headers: Record<string, unknown> }, name: string) =>
  (response.headers['set-cookie'] as string[] | undefined)?.find((item) => item.startsWith(`${name}=`))?.split(';')[0];
