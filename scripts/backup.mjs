// Bazanın və yüklənən faylların ehtiyat nüsxəsi: node scripts/backup.mjs
// BACKUP_DIR (standart .data/backup), BACKUP_DAYS (standart 14), PG_BIN (pg_dump PATH-da deyilsə, qovluğu).
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { connect, counts, hash, load, pack, pgEnv, run, tool } from './backup-lib.mjs';

const { env, db, media, backups } = load();
const days = Number(env.BACKUP_DAYS || 14);
if (!(days >= 1)) throw new Error('BACKUP_DAYS ən azı 1 olmalıdır');
const name = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const work = join(backups, `.${name}`);
await mkdir(work, { recursive: true, mode: 0o700 });

const client = await connect(db);
try {
  // Sətir sayı və nüsxə eyni andan götürülür, ona görə bərpada dəqiq tutuşdurmaq olur.
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const { rows: [{ id }] } = await client.query('SELECT pg_export_snapshot() AS id');
  await run(tool(env, 'pg_dump'), ['--format=custom', '--no-owner', '--no-privileges', `--snapshot=${id}`, '--file', join(work, 'db.dump')], pgEnv(db));
  const rows = await counts(client);
  // Fayllar bazadan sonra: bazada adı olan fayl nüsxədə də olur.
  const files = existsSync(media);
  if (files) await pack(media, join(work, 'media.tar.gz'));
  const parts = ['db.dump', ...(files ? ['media.tar.gz'] : [])];
  await writeFile(join(work, 'manifest.json'), JSON.stringify({ at: new Date().toISOString(), rows, sha256: Object.fromEntries(await Promise.all(parts.map(async (part) => [part, await hash(join(work, part))]))) }, null, 2), { mode: 0o600 });
  await rename(work, join(backups, name));
} catch (error) {
  await rm(work, { recursive: true, force: true });
  throw error;
} finally {
  await client.end();
}

// Yalnız bu skriptin adlandırdığı köhnə qovluqlar silinir.
for (const old of await readdir(backups)) {
  if (!/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/.test(old)) continue;
  if (Date.now() - Date.parse(`${old.slice(0, 10)}T${old.slice(11).replace(/-/g, ':')}Z`) > days * 86_400_000) await rm(join(backups, old), { recursive: true });
}
console.log(`Ehtiyat nüsxə hazırdır: ${join(backups, name)}`);
