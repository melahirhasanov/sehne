import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

const envFile = join(import.meta.dirname, '../../.env');
if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);

// Testlər həmişə ayrıca bazada işləyir, inkişaf məlumatına toxunmur.
const url = new URL(process.env.DATABASE_URL ?? 'postgresql://sehne:sehne_local@127.0.0.1:5433/sehne');
url.pathname = '/sehne_test';
process.env.DATABASE_URL = url.href;

// Poçt dövrünü işlədən fayllar bir-birinin məktubunu götürməsin deyə ardıcıl işləyir. Qalanları onlarla paraleldir.
const MAIL = ['test/tickets.test.ts', 'test/signing.test.ts', 'test/extras.test.ts', 'test/stage.test.ts', 'test/school.test.ts'];

// Bütün super adminləri bloklayan yoxlama buradadır, ona görə başqa heç nə ilə eyni anda işləmir.
const ALONE = ['test/users.test.ts'];

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'mail', include: MAIL, fileParallelism: false } },
      { extends: true, test: { name: 'api', include: ['test/**/*.test.ts'], exclude: [...MAIL, ...ALONE] } },
      { extends: true, test: { name: 'alone', include: ALONE, sequence: { groupOrder: 1 } } },
    ],
    globalSetup: './test/global-setup.ts',
    hookTimeout: 30_000,
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: url.href,
      WEB_ORIGIN: 'http://localhost:3000',
      AUTH_SECRET: 'yalniz-test-ucun-acar-0123456789abcdef',
      TICKET_SECRET: 'yalniz-test-ucun-bilet-acari-0123456789',
      MFA_ENFORCED: 'false',
      SMTP_URL: '',
      MEDIA_DIR: join(tmpdir(), 'sehne-test-media'),
      MAIL_DIR: join(tmpdir(), 'sehne-test-mail'),
    },
  },
});
