import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseEnv } from 'node:util';
import pg from 'pg';

const root = join(import.meta.dirname, '..');

/** Serverdə dəyişənləri systemd verir, lokalda .env oxunur. */
export function load() {
  const file = join(root, '.env');
  const env = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL yoxdur');
  return { env, db: new URL(env.DATABASE_URL), media: resolve(root, 'apps/api', env.MEDIA_DIR || '../../.data/media'), backups: resolve(root, env.BACKUP_DIR || '.data/backup') };
}
export const tool = (env, name) => (env.PG_BIN ? join(resolve(root, env.PG_BIN), name) : name);
/** Şifrə əmr sətrinə yox, mühitə yazılır: proses siyahısında görünmür. */
export const pgEnv = (db) => ({ ...process.env, PGHOST: db.hostname, PGPORT: db.port || '5432', PGUSER: decodeURIComponent(db.username), PGPASSWORD: decodeURIComponent(db.password), PGDATABASE: db.pathname.slice(1) });
export async function connect(db, name = db.pathname.slice(1)) {
  const client = new pg.Client({ host: db.hostname, port: Number(db.port || 5432), user: decodeURIComponent(db.username), password: decodeURIComponent(db.password), database: name });
  await client.connect();
  return client;
}
const finished = (child) =>
  new Promise((done, fail) => {
    child.on('error', (error) => fail(new Error(`${child.spawnfile} açılmadı: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${child.spawnfile} alınmadı (kod ${code})`))));
  });
export const run = (command, args, env) => finished(spawn(command, args, { env, stdio: ['ignore', 'inherit', 'inherit'] }));
/** tar: fayl yolları ona verilmir, çünki Windows-dakı bəzi tar-lar "C:" yolunu uzaq kompüter sayır. */
export async function pack(folder, file) {
  const child = spawn('tar', ['-czf', '-', '.'], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] });
  await Promise.all([finished(child), pipeline(child.stdout, createWriteStream(file, { mode: 0o600 }))]);
}
export async function unpack(file, folder) {
  const child = spawn('tar', ['-xzf', '-'], { cwd: folder, stdio: ['pipe', 'inherit', 'inherit'] });
  await Promise.all([finished(child), pipeline(createReadStream(file), child.stdin)]);
}
export async function hash(file) {
  const sum = createHash('sha256');
  await pipeline(createReadStream(file), sum);
  return sum.digest('hex');
}
export async function counts(client) {
  const { rows } = await client.query("SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const result = {};
  for (const { name } of rows) result[name] = Number((await client.query(`SELECT count(*) AS n FROM ${client.escapeIdentifier(name)}`)).rows[0].n);
  return result;
}
