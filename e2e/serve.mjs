// Playwright üçün server: ayrıca "sehne_e2e" bazası, hazır yığım və Caddy kimi işləyən kiçik proksi.
// Portlar (3100, 3101, 4100) lokal saytın portlarından ayrıdır, ikisi eyni vaxtda işləyə bilər.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { proxy } from '../scripts/proxy.mjs';

const root = join(import.meta.dirname, '..');
const file = join(root, '.env');
const env = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
const NAME = 'sehne_e2e';
const data = join(root, '.data', 'e2e');
const url = new URL(env.DATABASE_URL);
url.pathname = `/${NAME}`;
Object.assign(env, { DATABASE_URL: url.href, API_PORT: '4100', API_HOST: '127.0.0.1', WEB_ORIGIN: 'http://localhost:3100', MEDIA_DIR: join(data, 'media'), MAIL_DIR: join(data, 'mail'), SMTP_URL: '', BREVO_API_KEY: '', CLOUDINARY_URL: '', MFA_ENFORCED: 'false', NODE_ENV: 'development' });

for (const [path, name] of [['apps/api/dist/main.js', 'API'], ['apps/web/.next/BUILD_ID', 'sayt']]) if (!existsSync(join(root, path))) throw new Error(`Yığım yoxdur (${name}). Əvvəl: npx pnpm build`);

const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).href });
await admin.connect().catch(() => { throw new Error('Baza cavab vermir. Əvvəl: npx pnpm db'); });
await admin.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${NAME}`);
await admin.end();
rmSync(data, { recursive: true, force: true });

const api = { cwd: join(root, 'apps/api'), env, stdio: 'inherit' };
for (const command of ['prisma migrate deploy', 'tsx prisma/seed.ts']) if (spawnSync(`npx ${command}`, { ...api, shell: true }).status !== 0) throw new Error(`${command} alınmadı`);

const next = join(root, 'node_modules/next/dist/bin/next');
// -H yazılmır: onunla Next dil yönləndirməsini xarici ünvan sayır və proksi arxasında səhifələr açılmır.
const kids = [spawn(process.execPath, ['dist/main.js'], api), spawn(process.execPath, [next, 'start', '-p', '3101'], { cwd: join(root, 'apps/web'), env: { ...env, NODE_ENV: 'production' }, stdio: 'inherit' })];
const stop = (code) => { for (const kid of kids) kid.kill(); process.exit(code); };
for (const kid of kids) kid.on('exit', () => stop(1));
process.on('SIGINT', () => stop(0)).on('SIGTERM', () => stop(0));

proxy({ api: 4100, web: 3101 }).listen(3100, 'localhost');
