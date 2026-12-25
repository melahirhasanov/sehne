import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AdminRequest, type ArchiveInput, EMPTY_TEXT, type Localized, type RequestBoard } from '@sehne/shared';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService } from '../src/tickets/jobs.service.js';
import { startApp } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
let manager: Awaited<ReturnType<typeof api.signIn>>;
let typeId: string;
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sehne-arxiv-'));
  api = await startApp({ MEDIA_DIR: dir });
  manager = await api.signIn('EVENT_MANAGER');
  typeId = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'seminar' } })).id;
});
afterAll(async () => {
  await api.app.close();
  await rm(dir, { recursive: true, force: true });
});

const t = (az: string): Localized => ({ az, ru: '', en: '' });
const HOUR = 3_600_000;
const PDF = Buffer.from('%PDF-1.4\n%sınaq\n');

async function event(startsIn = -72) {
  const { id } = (await manager.post('/admin/events', { title: t(`Arxiv sınağı ${randomUUID().slice(0, 8)}`), typeId }).expect(201)).body as { id: string };
  const base = (await manager.get(`/admin/events/${id}`).expect(200)).body.event;
  const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
  await manager.put(`/admin/events/${id}`, { version: 0, event: { ...base, summary: t('Qısa'), description: t('Uzun'), format: 'ONLINE', startsAt: at(startsIn), endsAt: at(startsIn + 2) } }).expect(204);
  await manager.post(`/admin/events/${id}/publish`, {}).expect(204);
  return { id, slug: base.slug as string };
}
const input = (changes: Partial<ArchiveInput> = {}): ArchiveInput => ({ visible: true, text: t('Necə keçdi'), photoIds: [], videos: [], files: [], ...changes });
const save = (id: string, body: ArchiveInput) => manager.put(`/admin/events/${id}/archive`, body);
const upload = (id: string, data = PDF) => manager.post(`/admin/events/${id}/archive/files`).attach('file', data, 'slayd.pdf');
const VIDEO = { title: t('Yazı'), url: 'https://youtu.be/dQw4w9WgXcQ' };

describe('arxiv', () => {
  it('foto, video və PDF dərc olunur və hamıya açılır', async () => {
    const { id, slug } = await event();
    const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#333333' } }).png().toBuffer();
    const photo = (await manager.post('/admin/media').attach('file', png, 'a.png').expect(201)).body.id as string;
    const file = (await upload(id).expect(201)).body.id as string;
    await api.client().get(`/archive/files/${file}`).expect(404);
    await save(id, input({ photoIds: [photo], videos: [VIDEO], files: [{ id: file, title: t('Slaydlar: 1/2') }] })).expect(204);
    const page = (await api.client().get(`/archive/${slug}`).expect(200)).body;
    expect(page.photos).toHaveLength(1);
    expect(page.videos[0].embed).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    const response = await api.client().get(`/archive/files/${file}`).expect(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('attachment');
    expect(response.body).toEqual(PDF);
    expect((await api.client().get('/archive').expect(200)).body.items.some((item: { slug: string }) => item.slug === slug)).toBe(true);
    expect((await api.client().get(`/events/${slug}`).expect(200)).body.archived).toBe(true);

    // Gizlədiləndə hər şey, faylın birbaşa linki də bağlanır.
    await save(id, input({ visible: false, files: [{ id: file, title: t('Slaydlar') }] })).expect(204);
    await api.client().get(`/archive/${slug}`).expect(404);
    await api.client().get(`/archive/files/${file}`).expect(404);
    await manager.get(`/admin/archive-files/${file}`).expect(200);
    await save(id, input({ visible: false })).expect(204);
    await manager.get(`/admin/archive-files/${file}`).expect(404);
  });

  it('bitməyən tədbirin arxivi görünmür', async () => {
    const { id, slug } = await event(48);
    await save(id, input({ videos: [VIDEO] })).expect(204);
    await api.client().get(`/archive/${slug}`).expect(404);
    expect((await api.client().get(`/events/${slug}`).expect(200)).body.archived).toBe(false);
  });

  it('boş arxiv, yad video, PDF olmayan fayl və başqa tədbirin faylı qəbul edilmir', async () => {
    const [one, two] = [await event(), await event()];
    expect((await save(one.id, input()).expect(400)).body.code).toBe('EMPTY_ARCHIVE');
    await save(one.id, input({ videos: [{ title: EMPTY_TEXT, url: 'https://example.com/x' }] })).expect(400);
    expect((await upload(one.id, Buffer.from('<script>')).expect(400)).body.code).toBe('BAD_PDF');
    const file = (await upload(two.id).expect(201)).body.id as string;
    await save(one.id, input({ files: [{ id: file, title: t('Oğurluq') }] })).expect(409);
    const gate = await api.signIn('CHECKIN_STAFF');
    await gate.get(`/admin/events/${one.id}/archive`).expect(403);
  });
});

describe('tədbir müraciəti', () => {
  const form = (changes: object = {}) => ({ typeId, day: null, guests: 80, budget: 'UNKNOWN', wantedGuest: 'Ülkər Vəliyeva', services: ['VENUE', 'FOOD'], message: '', name: 'Fidan Sınaq', email: `mur-${randomUUID().slice(0, 8)}@sehne.test`, phone: '+994 50 123 45 67', lang: 'az', ...changes });

  it('müraciət lövhəyə düşür, cavab məktubu gedir, status və qeyd saxlanır', async () => {
    const body = form();
    await api.client().post('/event-requests', body).expect(204);
    await api.app.get(JobsService).tick();
    expect(api.letters.filter((item) => item.to === body.email)).toHaveLength(1);
    const find = async () => (await manager.get(`/admin/requests?q=${encodeURIComponent(body.email)}`).expect(200)).body as RequestBoard;
    const [card] = (await find()).NEW.items;
    expect(card).toMatchObject({ name: 'Fidan Sınaq', guests: 80 });
    await manager.put(`/admin/requests/${card!.id}/status`, { status: 'TALKING' }).expect(204);
    await manager.post(`/admin/requests/${card!.id}/notes`, { text: 'Zəng etdim' }).expect(204);
    expect((await find()).TALKING.total).toBe(1);
    const detail = (await manager.get(`/admin/requests/${card!.id}`).expect(200)).body as AdminRequest;
    expect(detail.notes[0]).toMatchObject({ text: 'Zəng etdim', author: 'Test EVENT_MANAGER' });
    expect(detail.services).toEqual(['VENUE', 'FOOD']);
    await manager.send('delete', `/admin/requests/${card!.id}`).expect(204);
    await manager.get(`/admin/requests/${card!.id}`).expect(404);
    const log = await api.prisma.auditLog.findFirstOrThrow({ where: { action: 'request.deleted', targetId: card!.id } });
    expect(JSON.stringify(log)).not.toContain('Fidan');
  });

  it('səhv məlumat sahəsi ilə qayıdır, icazəsiz görünmür, eyni ünvana çox göndərilmir', async () => {
    const wrong = (await api.client().post('/event-requests', form({ guests: 0, email: 'yox', day: '2020-01-01' })).expect(400)).body;
    expect(Object.keys(wrong.fields)).toEqual(expect.arrayContaining(['guests', 'email', 'day']));
    await api.client().post('/event-requests', form({ typeId: randomUUID() })).expect(400);
    await api.client().get('/admin/requests').expect(401);
    await (await api.signIn('CHECKIN_STAFF')).get('/admin/requests').expect(403);
    const email = `cox-${randomUUID().slice(0, 8)}@sehne.test`;
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await api.client().post('/event-requests', form({ email }))).status);
    expect(codes).toEqual([204, 204, 204, 429]);
  });
});
