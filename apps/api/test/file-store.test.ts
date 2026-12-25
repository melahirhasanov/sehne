import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { FileStore } from '../src/media/file-store.js';

/** Cloudinary-nin yerinə: imzanı onun qaydası ilə yoxlayır, faylları yaddaşda saxlayır. */
const SECRET = 'gizli';
const kept = new Map<string, Buffer>();
let server: Server;
let dir: string;
let calls = 0;
let down = false;

const signedRight = (params: Record<string, string>) => {
  const { signature, api_key, ...rest } = params;
  const text = Object.keys(rest).sort().map((key) => `${key}=${rest[key]}`).join('&');
  return api_key === 'acar' && signature === createHash('sha1').update(text + SECRET).digest('hex') && params.type === 'authenticated';
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sehne-store-'));
  server = createServer((request, response) => {
    void (async () => {
      calls++;
      const url = new URL(request.url!, 'http://x');
      const reply = (status: number, body: Buffer | string = '') => { response.writeHead(status); response.end(body); };
      if (down) return reply(500);
      const form = request.method === 'POST' ? await new Response(request as never, { headers: { 'content-type': request.headers['content-type']! } }).formData() : url.searchParams;
      const params: Record<string, string> = {};
      let file: Buffer | undefined;
      for (const [key, value] of form.entries()) if (typeof value === 'string') params[key] = value; else file = Buffer.from(await value.arrayBuffer());
      if (!signedRight(params)) return reply(401);
      const id = params.public_id!;
      // Əsl Cloudinary də uzantısız "raw" adı rədd edir.
      if (!/\.[a-z]+$/.test(id)) return reply(400);
      if (url.pathname === '/v1_1/bulud/raw/upload') {
        if (file!.length > 10 * 1024 * 1024) return reply(400);
        kept.set(id, file!);
        return reply(200, '{}');
      }
      if (url.pathname === '/v1_1/bulud/raw/download') return kept.has(id) ? reply(200, kept.get(id)) : reply(404);
      if (url.pathname === '/v1_1/bulud/raw/destroy') { kept.delete(id); return reply(200, '{}'); }
      reply(404);
    })();
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
});
afterAll(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});
const store = () => new FileStore({ ...loadEnv(), MEDIA_DIR: dir, CLOUDINARY_URL: `cloudinary://acar:${SECRET}@bulud`, CLOUDINARY_API: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });

it('disk silinəndə 20 MB-lıq fayl hissələrdən eyni ilə qayıdır, eyni anda istənəndə bir dəfə yüklənir', async () => {
  const data = Buffer.alloc(20 * 1024 * 1024, 'Səhnə 123 ');
  await store().save('files/boyuk.pdf', data);
  expect([...kept.keys()].sort()).toEqual(['sehne/files/boyuk-0.dat', 'sehne/files/boyuk-1.dat', 'sehne/files/boyuk-2.dat']);
  await rm(dir, { recursive: true });
  const fresh = store();
  calls = 0;
  expect(await Promise.all([fresh.ready('files/boyuk.pdf'), fresh.ready('files/boyuk.pdf')])).toEqual([true, true]);
  expect(calls).toBe(3);
  expect((await readFile(fresh.path('files/boyuk.pdf'))).equals(data)).toBe(true);
});

it('olmayan və uydurma fayl gəlmir, silinən fayl hər iki yerdən gedir', async () => {
  const files = store();
  expect(await files.ready('yoxdur.webp')).toBe(false);
  calls = 0;
  expect(await files.ready('uydurma.webp', async () => false)).toBe(false);
  expect(calls).toBe(0);
  await files.save('course/a', Buffer.from('a'));
  await rm(files.path('course/a'));
  await files.remove('course/a');
  expect(kept.has('sehne/course/a-0.dat')).toBe(false);
  expect(await files.ready('course/a')).toBe(false);
});

it('Cloudinary cavab verməsə, yükləmə alınmamış sayılır və diskdə qalıq olmur', async () => {
  const files = store();
  down = true;
  await expect(files.save('course/b', Buffer.from('b'))).rejects.toThrow('500');
  down = false;
  expect(await files.ready('course/b')).toBe(false);
});
