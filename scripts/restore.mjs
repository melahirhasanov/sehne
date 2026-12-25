// Bərpa: node scripts/restore.mjs <nüsxə qovluğu> <yeni baza adı> <yeni fayl qovluğu>
// Heç nəyin üstünə yazmır: baza da, qovluq da yeni olmalıdır. Yoxlayandan sonra .env-də DATABASE_URL və MEDIA_DIR dəyişilir.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { connect, counts, hash, load, pgEnv, run, tool, unpack } from './backup-lib.mjs';

const [from, name, files] = process.argv.slice(2);
if (!from || !files || !/^[a-z][a-z0-9_]{0,50}$/.test(name ?? '')) throw new Error('İstifadə: node scripts/restore.mjs <nüsxə qovluğu> <yeni baza adı> <yeni fayl qovluğu>');
const { env, db } = load();
const folder = resolve(from);
const target = resolve(files);
if (existsSync(target)) throw new Error(`${target} artıq var. Yeni qovluq adı yaz`);
const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
for (const [part, sum] of Object.entries(manifest.sha256)) if ((await hash(join(folder, part))) !== sum) throw new Error(`${part} zədələnib, başqa nüsxə seç`);

const admin = await connect(db, 'postgres');
try {
  if ((await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount) throw new Error(`"${name}" bazası artıq var. Yeni ad yaz`);
  await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(name)}`);
} finally {
  await admin.end();
}
await run(tool(env, 'pg_restore'), ['--no-owner', '--no-privileges', '--exit-on-error', '--dbname', name, join(folder, 'db.dump')], pgEnv(db));
await mkdir(target, { recursive: true, mode: 0o700 });
if (manifest.sha256['media.tar.gz']) await unpack(join(folder, 'media.tar.gz'), target);

const client = await connect(db, name);
const now = await counts(client);
await client.end();
const wrong = Object.keys({ ...manifest.rows, ...now }).filter((table) => manifest.rows[table] !== now[table]);
if (wrong.length) throw new Error(`Sətir sayı tutmur: ${wrong.join(', ')}`);
console.log(`Bərpa düzgündür: ${Object.keys(now).length} cədvəl, ${Object.values(now).reduce((sum, value) => sum + value, 0)} sətir. Baza: ${name}, fayllar: ${target}`);
