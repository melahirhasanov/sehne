// Bir kiçik serverdə təqdimat (Render): `node scripts/render.mjs build`, sonra `node scripts/render.mjs`.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { proxy } from './proxy.mjs';

const root = join(import.meta.dirname, '..');
// Ünvanı Render özü verir. Öz domenin olanda WEB_ORIGIN yaz.
const env = { ...process.env, NODE_ENV: 'production', WEB_ORIGIN: process.env.WEB_ORIGIN || process.env.RENDER_EXTERNAL_URL, API_PORT: '4000', API_HOST: '127.0.0.1' };
if (!env.WEB_ORIGIN) throw new Error('WEB_ORIGIN yoxdur');

if (process.argv[2] === 'build') {
  const run = (command) => {
    if (spawnSync(command, { cwd: root, env, stdio: 'inherit', shell: true }).status !== 0) process.exit(1);
  };
  run('npx pnpm --filter @sehne/shared build');
  run('npx pnpm --filter @sehne/api build');
  run('npx pnpm --filter @sehne/api migrate');
  if (env.DEMO_SITE === 'true') run('npx pnpm --filter @sehne/api seed');
  run('npx pnpm --filter @sehne/web build');
} else {
  // Pulsuz serverdə 512 MB var: hər prosesin yaddaşına hədd qoyulur ki, server öldürülməsin.
  const start = (dir, args, heap, extra = {}) => spawn(process.execPath, [`--max-old-space-size=${heap}`, ...args], { cwd: join(root, dir), env: { ...env, ...extra }, stdio: 'inherit' });
  const kids = [
    start('apps/api', ['dist/main.js'], 160),
    start('apps/web', [join(root, 'node_modules/next/dist/bin/next'), 'start', '-p', '3001'], 160),
  ];
  let stopping = false;
  const stop = (code) => {
    if (stopping) return;
    stopping = true;
    for (const kid of kids) kid.kill('SIGTERM');
    setTimeout(() => process.exit(code), 5000).unref();
    Promise.all(kids.map((kid) => kid.exitCode !== null || new Promise((done) => kid.once('exit', done)))).then(() => process.exit(code));
  };
  // Biri dayansa, hamısı dayanır və Render xidməti yenidən başladır.
  for (const kid of kids) kid.on('exit', () => stop(1));
  process.on('SIGTERM', () => stop(0)).on('SIGINT', () => stop(0));
  // Render Cloudflare arxasındadır: bu başlığı Cloudflare yazır, istifadəçi saxtalaşdıra bilmir.
  proxy({ api: 4000, web: 3001, clientIp: (request) => request.headers['cf-connecting-ip'] ?? request.headers['x-forwarded-for']?.split(',')[0].trim() ?? request.socket.remoteAddress }).listen(Number(process.env.PORT || 10000), '0.0.0.0');
}
