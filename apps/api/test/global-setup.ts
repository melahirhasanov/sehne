import { execSync } from 'node:child_process';
import { join } from 'node:path';
import pg from 'pg';

/** Hər dəfə təmiz test bazası yaradır. */
export default async function setup() {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.pathname !== '/sehne_test') throw new Error('Testlər yalnız sehne_test bazasında işləyir.');
  const client = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).href, connectionTimeoutMillis: 3000 });
  await client.connect().catch(() => {
    throw new Error('Baza işləmir. Əvvəl başqa terminalda `npx pnpm db` və ya `npx pnpm dev` işlət.');
  });
  await client.query('DROP DATABASE IF EXISTS sehne_test WITH (FORCE)');
  await client.query('CREATE DATABASE sehne_test');
  await client.end();
  execSync('npx prisma migrate deploy', { cwd: join(import.meta.dirname, '..'), env: process.env, stdio: 'pipe' });
}
