import { randomUUID } from 'node:crypto';
import { type AdminHome, EMPTY_TEXT, type HomeData, type HomeInput, type Localized, type SearchHit, type TrashRow } from '@sehne/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import writeExcelFile from 'write-excel-file/node';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
let api: App;
let editor: Client;
let boss: Client;
beforeAll(async () => {
  api = await startApp();
  [editor, boss] = await Promise.all([api.signIn('CONTENT_EDITOR'), api.signIn('SUPER_ADMIN')]);
});
afterAll(() => api.app.close());
const t = (az: string, ru = ''): Localized => ({ az, ru, en: '' });
const code = () => randomUUID().slice(0, 8);

describe('ana səhifə', () => {
  it('mətn, sıra və görünmə koda toxunmadan dəyişir', async () => {
    const { hero, sections } = (await editor.get('/admin/home').expect(200)).body as AdminHome;
    const before: HomeInput = { hero, sections };
    const read = async (lang = 'az') => (await api.client().get(`/home?lang=${lang}`).expect(200)).body as HomeData;
    const section = (kind: HomeInput['sections'][number]['kind'], extra = {}) => ({ kind, visible: true, title: EMPTY_TEXT, text: EMPTY_TEXT, button: EMPTY_TEXT, href: '', imageId: null, ...extra });
    try {
      const home: HomeInput = { hero: { ...before.hero, title: t('Yeni başlıq', 'Новый заголовок') }, sections: [section('text', { title: t('Bizim sözümüz') }), section('courses'), section('events'), section('archive', { visible: false })] };
      await editor.put('/admin/home', home).expect(204);
      const now = await read();
      expect(now.hero.title).toBe('Yeni başlıq');
      expect(now.sections.map((item) => item.kind)).toEqual(['text', 'courses', 'events']);
      expect((await read('ru')).hero.title).toBe('Новый заголовок');
      await editor.put('/admin/home', { ...home, sections: [section('events'), section('events')] }).expect(400);
      await editor.put('/admin/home', { ...home, sections: [section('text', { title: t('x'), button: t('Bas'), href: 'javascript:alert(1)' })] }).expect(400);
      await editor.put('/admin/home', { ...home, hero: { ...home.hero, imageId: randomUUID() } }).expect(400);
    } finally {
      await editor.put('/admin/home', before).expect(204);
    }
  });
});

describe('səhifələr və səbət', () => {
  it('əsas səhifələr var və silinmir', async () => {
    for (const slug of ['haqqimizda', 'elaqe', 'qaydalar', 'mexfilik'])
      for (const lang of ['az', 'ru', 'en']) expect((await api.client().get(`/pages/${slug}?lang=${lang}`).expect(200)).body).toMatchObject({ translated: true });
    const { id } = await api.prisma.page.findUniqueOrThrow({ where: { slug: 'mexfilik' } });
    await editor.send('delete', `/admin/pages/${id}`).expect(409);
  });

  it('öz səhifəsi yaranır, silinəndə səbətə düşür və bərpa olunur', async () => {
    const slug = `sehife-${code()}`;
    const page = { slug, title: t('Partnyorlar'), body: t('Mətn'), visible: true, inMenu: true };
    await editor.post('/admin/pages', { ...page, slug: 'admin' }).expect(400);
    const { id } = (await editor.post('/admin/pages', page).expect(201)).body;
    await editor.post('/admin/pages', page).expect(409);
    expect((await api.client().get('/site').expect(200)).body.pages).toContainEqual({ slug, title: 'Partnyorlar', inMenu: true });
    await editor.send('delete', `/admin/pages/${id}`).expect(204);
    await api.client().get(`/pages/${slug}`).expect(404);
    const row = async () => ((await editor.get('/admin/trash').expect(200)).body as TrashRow[]).find((item) => item.name === 'Partnyorlar' && item.type === 'page');
    const item = await row();
    expect(item).toMatchObject({ author: editor.user.name });
    // Səbəti görən, amma bu növə icazəsi olmayan bərpa edə bilmir.
    const manager = await api.signIn('EVENT_MANAGER');
    expect(((await manager.get('/admin/trash').expect(200)).body as TrashRow[]).some((other) => other.type === 'page')).toBe(false);
    await manager.post(`/admin/trash/page/${item!.id}/restore`).expect(403);
    await editor.post(`/admin/trash/page/${item!.id}/restore`).expect(204);
    await api.client().get(`/pages/${slug}`).expect(200);
    await editor.post(`/admin/trash/page/${item!.id}/restore`).expect(404);
  });

  it('qonaq şəxsi məlumatı ilə, məkan zalları ilə qayıdır', async () => {
    const guest = await api.prisma.speaker.create({ data: { links: {}, slug: `q-${code()}`, name: t('Silinən qonaq'), role: t('Yazıçı'), bio: EMPTY_TEXT, searchText: 'x', private: { create: { contract: 'M-1', fee: 5000, technical: '' } } } });
    const venue = await api.prisma.venue.create({ data: { name: t('Silinən məkan'), address: t('Bakı'), searchText: 'x', halls: { create: { name: t('Böyük zal'), capacity: 100 } } } });
    const restore = async (type: 'guest' | 'venue', name: string) => {
      const item = ((await boss.get('/admin/trash').expect(200)).body as TrashRow[]).find((row) => row.type === type && row.name === name)!;
      await boss.post(`/admin/trash/${type}/${item.id}/restore`).expect(204);
    };
    await boss.send('delete', `/admin/guests/${guest.id}`).expect(204);
    await boss.send('delete', `/admin/venues/${venue.id}`).expect(204);
    await restore('guest', 'Silinən qonaq');
    await restore('venue', 'Silinən məkan');
    expect(await api.prisma.speaker.findUnique({ where: { id: guest.id }, include: { private: true } })).toMatchObject({ private: { contract: 'M-1', fee: 5000 } });
    expect(await api.prisma.venue.findUnique({ where: { id: venue.id }, include: { halls: true } })).toMatchObject({ halls: [{ capacity: 100 }] });
  });
});

describe('axtarış', () => {
  it('hər kəs yalnız icazəsi olanı tapır', async () => {
    const word = `axtar${code()}`;
    await api.prisma.user.create({ data: { name: `Adam ${word}`, email: `${word}@sehne.test`, roles: { create: { roleKey: 'STUDENT' } } } });
    await api.prisma.speaker.create({ data: { links: {}, slug: word, name: t(`Qonaq ${word}`), role: EMPTY_TEXT, bio: EMPTY_TEXT, searchText: `qonaq ${word}` } });
    const types = async (who: Client) => ((await who.get(`/admin/search?q=${word}`).expect(200)).body as SearchHit[]).map((hit) => hit.type).sort();
    expect(await types(boss)).toEqual(['guest', 'user']);
    expect(await types(editor)).toEqual(['guest']);
    expect(await types(await api.signIn('CHECKIN_STAFF'))).toEqual([]);
  });
});

describe('istifadəçi idxalı', () => {
  const sheet = (rows: string[][]) => writeExcelFile([['Ad və soyad', 'E-poçt', 'Rol', 'Valideynin e-poçtu'], ...rows].map((row) => row.map((value) => ({ value, type: String }))), { sheet: 'S' }).toBuffer();
  const upload = (who: Client, file: Buffer) => who.send('post', '/admin/users/import').attach('file', file, 'siyahi.xlsx');

  it('səhv sətir varsa heç kim yaranmır, düzgün faylda valideyn də bağlanır', async () => {
    const [child, parent] = [`usaq-${code()}@sehne.test`, `ana-${code()}@sehne.test`];
    const bad = await upload(boss, await sheet([['Aysel Məmmədova', child, 'Şagird', parent], ['X', 'səhv', 'Direktor', '']])).expect(200);
    expect(bad.body.added).toBe(0);
    expect(new Set(bad.body.errors.map((item: { row: number }) => item.row))).toEqual(new Set([2, 3]));
    expect(await api.prisma.user.count({ where: { email: child } })).toBe(0);
    const good = await sheet([['Aysel Məmmədova', child, 'Şagird', parent], ['Rəna Məmmədova', parent, 'valideyn', '']]);
    expect((await upload(boss, good).expect(200)).body).toEqual({ added: 2, linked: 1, errors: [] });
    expect((await upload(boss, good).expect(200)).body).toMatchObject({ added: 0, errors: [{ row: 2 }, { row: 3 }] });
    const user = await api.prisma.user.findUniqueOrThrow({ where: { email: child }, include: { parents: true } });
    expect(user.parents).toHaveLength(1);
    await upload(boss, Buffer.from('excel deyil')).expect(400);
    await boss.get('/admin/users/template.xlsx').expect(200);
  });
});

describe('istifadəçi kimi bax', () => {
  it('yalnız oxumaq olur, jurnala yazılır, işçi hesabına baxmaq olmur', async () => {
    const admin = await api.signIn('SUPER_ADMIN');
    const student = await api.signIn('STUDENT');
    await admin.post(`/admin/users/${editor.user.id}/view-as`).expect(403);
    await admin.post(`/admin/users/${student.user.id}/view-as`).expect(204);
    expect((await admin.get('/auth/me').expect(200)).body).toMatchObject({ id: student.user.id, viewer: { name: admin.user.name } });
    await admin.get('/student').expect(200);
    await admin.post('/notices/read').expect(403);
    await admin.get('/admin/users').expect(403);
    await admin.send('delete', '/auth/view-as').expect(204);
    expect((await admin.get('/auth/me').expect(200)).body).toMatchObject({ id: admin.user.id, viewer: null });
    expect(await api.prisma.auditLog.count({ where: { action: 'user.viewed_as', targetId: student.user.id } })).toBe(1);
  });
});
