// Bir komanda ilə: .env, baza, miqrasiya, API və sayt.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';

const root = join(import.meta.dirname, '..');
const envFile = join(root, '.env');
// Çatışmayan dəyişənlər .env.example-dan əlavə olunur, mövcud dəyərlərə toxunulmur.
const existing = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const missing = Object.entries(parseEnv(readFileSync(join(root, '.env.example'), 'utf8')))
  .filter(([key]) => !(key in existing))
  .map(([key, value]) => `${key}=${value === 'auto' ? randomBytes(key.endsWith('_SECRET') ? 32 : 9).toString('base64url') : value}`);
if (missing.length) appendFileSync(envFile, `\n${missing.join('\n')}\n`);
process.loadEnvFile(envFile);

const db = new URL(process.env.DATABASE_URL);
const port = Number(db.port || 5432);
const children = [];
let stopDatabase = () => {};
let stopping = false;

const reachable = () =>
  new Promise((resolve) => {
    const socket = connect({ host: db.hostname, port, timeout: 1000 });
    const done = (ok) => (socket.destroy(), resolve(ok));
    socket.once('connect', () => done(true)).once('error', () => done(false)).once('timeout', () => done(false));
  });

async function startDatabase() {
  if (await reachable()) return console.log(`Baza artıq işləyir (port ${port}).`);
  if (!['127.0.0.1', 'localhost'].includes(db.hostname)) throw new Error(`Baza cavab vermir: ${db.hostname}:${port}`);
  if (process.platform !== 'win32') throw new Error('Baza işləmir. Əvvəl `npx pnpm services` ilə Docker servislərini qaldır.');

  const { initdb } = await import('@embedded-postgres/windows-x64');
  const native = dirname(dirname(initdb));
  // Postgres 260 simvoldan uzun yolu aça bilmir, ona görə proqrama qısa keçiddən baxırıq.
  const link = join(tmpdir(), `sehne-pg-${createHash('sha1').update(native).digest('hex').slice(0, 8)}`);
  if (!existsSync(join(link, 'bin'))) symlinkSync(native, link, 'junction');
  const exec = (name, args) => {
    const result = spawnSync(join(link, 'bin', `${name}.exe`), args, { stdio: ['ignore', 'ignore', 'inherit'] });
    if (result.status !== 0) throw new Error(`${name} alınmadı (kod ${result.status}). Jurnal: .data/postgres.log`);
  };

  const data = join(root, '.data', 'pg');
  const isNew = !existsSync(join(data, 'PG_VERSION'));
  if (isNew) {
    mkdirSync(join(root, '.data'), { recursive: true });
    const passwordFile = join(root, '.data', 'pw');
    writeFileSync(passwordFile, decodeURIComponent(db.password));
    try {
      exec('initdb', ['-D', data, '-U', db.username, '-A', 'scram-sha-256', `--pwfile=${passwordFile}`, '-E', 'UTF8', '--locale=C']);
    } finally {
      rmSync(passwordFile);
    }
  }
  exec('pg_ctl', ['start', '-w', '-D', data, '-l', join(root, '.data', 'postgres.log'), '-o', `-p ${port} -c listen_addresses=127.0.0.1`]);
  stopDatabase = () => exec('pg_ctl', ['stop', '-m', 'fast', '-D', data]);

  const name = db.pathname.slice(1);
  const client = new pg.Client({ connectionString: Object.assign(new URL(db), { pathname: '/postgres' }).href });
  await client.connect();
  const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!found.rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  await client.end();
  console.log(`Lokal baza qalxdı (port ${port}, qovluq .data/pg).`);
}

/** Video dərs serveri. Yalnız bu kompüterdən görünür. Sirr proses siyahısında görünməsin deyə mühit dəyişəni ilə verilir. */
function startVideo() {
  const url = process.env.LIVEKIT_URL && new URL(process.env.LIVEKIT_URL);
  if (!url || !['127.0.0.1', 'localhost'].includes(url.hostname)) return;
  const file = join(root, '.data', 'livekit', process.platform === 'win32' ? 'livekit-server.exe' : 'livekit-server');
  if (!existsSync(file)) return console.log('LiveKit tapılmadı (.data/livekit). Video dərs otağı açılmayacaq, qalan hər şey işləyir.');
  const videoPort = Number(url.port || 7880);
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  const config = {
    port: videoPort,
    bind_addresses: ['127.0.0.1'],
    // node_ip yazılmır: brauzer Wi-Fi ünvanından danışanda 127.0.0.1-ə çata bilmir, ona görə hər iki ünvan təklif olunur.
    rtc: { tcp_port: videoPort + 1, udp_port: videoPort + 2, use_external_ip: false, enable_loopback_candidate: true },
    keys: { [key]: secret },
    webhook: { api_key: key, urls: [`http://127.0.0.1:${process.env.API_PORT ?? 4000}/api/v1/lessons/webhook`] },
    logging: { level: 'warn' },
  };
  const child = spawn(file, [], { env: { ...process.env, LIVEKIT_CONFIG: JSON.stringify(config) }, stdio: ['ignore', 'inherit', 'inherit'] });
  children.push(child);
  child.once('exit', (code) => stopping || console.error(`LiveKit dayandı (kod ${code}). Video dərs otağı işləmir.`));
  console.log(`Video server qalxdı (port ${videoPort}).`);
}

function run(filter, script, extra = []) {
  // Arqumentlər sabitdir, istifadəçi mətni qarışmır.
  return spawn(['npx', 'pnpm', '--filter', filter, 'run', script, ...extra].join(' '), {
    cwd: root,
    // Next portu PORT-dan oxuyur, API isə API_PORT-dan.
    env: { ...process.env, PORT: process.env.WEB_PORT ?? '3000' },
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: true,
  });
}

const finish = (child, name) =>
  new Promise((resolve, reject) =>
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${name} alınmadı (kod ${code})`)))),
  );

async function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  stopDatabase();
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  await startDatabase();
  await Promise.all([
    finish(run('@sehne/shared', 'build'), 'shared'),
    finish(run('@sehne/api', 'generate'), 'prisma generate'),
  ]);
  await finish(run('@sehne/api', 'migrate'), 'miqrasiya');
  if (process.env.NODE_ENV !== 'production') await finish(run('@sehne/api', 'seed'), 'nümunə hesablar');
  if (process.argv.includes('--db-only')) {
    console.log('Baza hazırdır. Dayandırmaq üçün Ctrl+C.');
    setInterval(() => {}, 1 << 30);
  } else {
    startVideo();
    for (const name of ['@sehne/api', '@sehne/web']) {
      const child = run(name, 'dev');
      children.push(child);
      child.once('exit', (code) => stop(code ?? 1));
    }
  }
} catch (error) {
  console.error(error);
  await stop(1);
}
