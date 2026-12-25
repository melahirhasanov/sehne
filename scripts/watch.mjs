// Sağlamlıq yoxlaması: node scripts/watch.mjs. Serverdə hər 5 dəqiqədən bir işləyir.
// Vəziyyət dəyişəndə (nasazlıq və ya düzəlmə) ALERT_EMAIL ünvanına bir məktub gedir, hər dəfə yox.
import { mkdir, readdir, readFile, statfs, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { connect as tls } from 'node:tls';
import { createTransport } from 'nodemailer';
import { connect, load } from './backup-lib.mjs';

const { env, db, media, backups } = load();
const site = new URL(env.WEB_ORIGIN || 'http://localhost:3000');
const get = async (url) => {
  const answer = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'manual' });
  if (!answer.ok) throw new Error(`cavab ${answer.status}`);
};
const checks = {
  'Sayt': () => get(site),
  'API və baza': () => get(new URL('/api/v1/health', site)),
  'Video server': async () => { if (env.LIVEKIT_URL) await get(env.LIVEKIT_URL.replace(/^ws/, 'http')); },
  'Https sertifikatı': () => site.protocol === 'https:' && new Promise((done, fail) => {
    const socket = tls({ host: site.hostname, port: Number(site.port || 443), servername: site.hostname, timeout: 15_000 }, () => {
      const days = Math.floor((Date.parse(socket.getPeerCertificate().valid_to) - Date.now()) / 86_400_000);
      socket.destroy();
      if (days < 10) fail(new Error(`${days} gün qalıb`)); else done();
    }).on('error', fail).on('timeout', () => socket.destroy(new Error('cavab yoxdur')));
  }),
  'Disk': async () => {
    const { bavail, blocks } = await statfs(media).catch(() => statfs(dirname(media)));
    const free = Math.round((bavail / blocks) * 100);
    if (free < 15) throw new Error(`${free}% boş yer qalıb`);
  },
  'Ehtiyat nüsxə': async () => {
    const last = (await readdir(backups).catch(() => [])).filter((name) => /^\d{4}-\d\d-\d\dT/.test(name)).sort().at(-1);
    if (!last) throw new Error('heç bir nüsxə yoxdur');
    const hours = Math.floor((Date.now() - Date.parse(JSON.parse(await readFile(resolve(backups, last, 'manifest.json'), 'utf8')).at)) / 3_600_000);
    if (hours > 26) throw new Error(`sonuncu nüsxə ${hours} saat əvvəldir`);
  },
  'Məktublar': async () => {
    const client = await connect(db);
    try {
      const { rows: [{ n }] } = await client.query(`SELECT count(*)::int AS n FROM "MailJob" WHERE "sentAt" IS NULL AND "attempts" >= 3`);
      if (n) throw new Error(`${n} məktub göndərilə bilmir`);
    } finally {
      await client.end();
    }
  },
};

const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  try {
    await check();
    return [name, ''];
  } catch (error) {
    return [name, error.cause?.code ?? error.message];
  }
}));
const bad = results.filter(([, problem]) => problem);
for (const [name, problem] of results) console.log(`${problem ? 'NASAZ ' : 'qaydada'} ${name}${problem ? `: ${problem}` : ''}`);

const file = resolve(env.WATCH_STATE || '.data/watch.json');
const before = await readFile(file, 'utf8').then(JSON.parse, () => ({ bad: [], pending: [] }));
const now = bad.map(([name]) => name);
// Bir dəfəlik kəsinti məktub yaratmır: nasazlıq iki yoxlamada ardıcıl görünməlidir.
const sure = now.filter((name) => before.bad.includes(name) || before.pending.includes(name));
const changed = sure.join() !== before.bad.join();
let sent = !changed;
if (changed && env.SMTP_URL && env.ALERT_EMAIL) {
  const text = sure.length ? bad.filter(([name]) => sure.includes(name)).map(([name, problem]) => `${name}: ${problem}`).join('\n') : 'Bütün yoxlamalar yenidən qaydasındadır.';
  sent = await createTransport({ url: env.SMTP_URL, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 }).sendMail({ from: env.MAIL_FROM, to: env.ALERT_EMAIL, subject: sure.length ? `Səhnə: nasazlıq (${sure.join(', ')})` : 'Səhnə: hər şey düzəldi', text }).then(() => true, (error) => (console.error(`Xəbərdarlıq məktubu getmədi: ${error.message}`), false));
} else if (changed) sent = true;
await mkdir(dirname(file), { recursive: true });
// Məktub getməyibsə, köhnə vəziyyət qalır və növbəti yoxlamada yenidən göndərilir.
await writeFile(file, JSON.stringify({ bad: sent ? sure : before.bad, pending: now }));
process.exitCode = bad.length ? 1 : 0;
