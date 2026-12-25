import { EMPTY_TEXT, type EventInput, type Localized } from '@sehne/shared';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
let manager: Awaited<ReturnType<typeof api.signIn>>;
let typeId: string;
let venue: { id: string; hallId: string };
beforeAll(async () => {
  api = await startApp();
  manager = await api.signIn('EVENT_MANAGER');
  typeId = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'gorus' } })).id;
  const { id } = (await manager.post('/admin/venues', { name: t('Yaşıl teatr'), address: t('Bakı, Sınaq küçəsi 1', 'Баку, улица Проверки 1'), lat: 40.37, lng: 49.84, halls: [{ name: t('Böyük zal'), capacity: 300 }] }).expect(201)).body;
  venue = { id, hallId: (await manager.get(`/admin/venues/${id}`).expect(200)).body.halls[0].id };
});
afterAll(() => api.app.close());

const t = (az: string, ru = '', en = ''): Localized => ({ az, ru, en });
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const visitor = () => api.client();
let number = 0;

async function draft(changes: Partial<EventInput> = {}) {
  const title = changes.title ?? t(`Sınaq tədbiri ${++number}`);
  const { id } = (await manager.post('/admin/events', { title, typeId }).expect(201)).body as { id: string };
  const event: EventInput = { title, summary: t('Qısa təsvir'), description: t('Uzun mətn'), refund: EMPTY_TEXT, typeId, format: 'LIVE', startsAt: inHours(48), endsAt: inHours(50), venueId: venue.id, hallId: venue.hallId, coverId: null, ageLimit: null, guestIds: [], sessions: [], faq: [], sponsors: [], ...changes };
  await manager.put(`/admin/events/${id}`, { version: 0, event }).expect(204);
  const { slug } = (await manager.get(`/admin/events/${id}`).expect(200)).body.event;
  return { id, slug, event };
}
async function published(changes: Partial<EventInput> = {}) {
  const item = await draft(changes);
  await manager.post(`/admin/events/${item.id}/publish`, {}).expect(204);
  return item;
}
const guest = async (name: Localized, visible = true) => (await manager.post('/admin/guests', { name, role: t('Yazıçı'), bio: t('Bio'), photoId: null, links: [], visible }).expect(201)).body.id as string;
const slugs = async (query: string) => ((await visitor().get(`/events?size=100&${query}`).expect(200)).body.items as { slug: string }[]).map((item) => item.slug);

describe('dərc', () => {
  it('qaralama, planlı, dərcdən çıxarılan və silinən tədbir saytda heç yerdə görünmür', async () => {
    const hidden = [await draft(), await draft(), await published(), await published()];
    await manager.post(`/admin/events/${hidden[1]!.id}/publish`, { at: inHours(1) }).expect(204);
    await manager.post(`/admin/events/${hidden[2]!.id}/unpublish`).expect(204);
    await manager.send('delete', `/admin/events/${hidden[3]!.id}`).expect(204);
    const [list, map] = [await slugs(''), (await visitor().get('/sitemap').expect(200)).text];
    for (const { slug } of hidden) {
      await visitor().get(`/events/${slug}`).expect(404);
      await visitor().get(`/events/${slug}/calendar.ics`).expect(404);
      expect(list).not.toContain(slug);
      expect(map).not.toContain(`"${slug}"`);
    }
  });

  it('planlı tədbir vaxtı çatanda özü görünür', async () => {
    const { id, slug } = await draft();
    await manager.post(`/admin/events/${id}/publish`, { at: inHours(1) }).expect(204);
    expect((await manager.get(`/admin/events/${id}`)).body.state).toBe('scheduled');
    await api.prisma.event.update({ where: { id }, data: { publishAt: new Date(Date.now() - 1000) } });
    await visitor().get(`/events/${slug}`).expect(200);
  });

  it('yarımçıq tədbir dərc olunmur, çatmayan sahələr göstərilir', async () => {
    const { id } = (await manager.post('/admin/events', { title: t('Yarımçıq'), typeId }).expect(201)).body;
    const { body } = await manager.post(`/admin/events/${id}/publish`, {}).expect(400);
    expect(Object.keys(body.fields).sort()).toEqual(['description.az', 'endsAt', 'startsAt', 'summary.az', 'venueId']);
  });

  it('dərc olunmuş tədbirin vacib məlumatı silinmir, ünvanı dəyişmir', async () => {
    const { id, event } = await published();
    const { version } = (await manager.get(`/admin/events/${id}`)).body;
    await manager.put(`/admin/events/${id}`, { version, event: { ...event, venueId: null, hallId: null } }).expect(400);
    await manager.put(`/admin/events/${id}`, { version, event: { ...event, slug: 'basqa-unvan' } }).expect(409);
  });

  it('ləğv olunan tədbir səbəbi ilə saytda qalır', async () => {
    const { id, slug } = await published();
    await manager.post(`/admin/events/${id}/cancel`, { reason: t('Qonaq xəstələnib', 'Гость заболел') }).expect(204);
    expect((await visitor().get(`/events/${slug}?lang=ru`).expect(200)).body).toMatchObject({ cancelled: true, cancelReason: 'Гость заболел' });
    expect((await visitor().get(`/events/${slug}/calendar.ics`)).text).toContain('STATUS:CANCELLED');
  });

  it('məzmun redaktoru yazır, amma dərc edə bilmir', async () => {
    const editor = await api.signIn('CONTENT_EDITOR');
    const { id } = (await editor.post('/admin/events', { title: t('Redaktor yazdı'), typeId }).expect(201)).body;
    await editor.post(`/admin/events/${id}/publish`, {}).expect(403);
    await editor.send('delete', `/admin/events/${id}`).expect(403);
  });

  it('səbətdən bərpa olunan tədbir qaralama kimi qayıdır, 30 gündən sonra silinir', async () => {
    const [kept, old] = [await published(), await published()];
    for (const { id } of [kept, old]) await manager.send('delete', `/admin/events/${id}`).expect(204);
    await api.prisma.event.update({ where: { id: old.id }, data: { deletedAt: new Date(Date.now() - 31 * 24 * HOUR) } });
    const trash = (await manager.get('/admin/events?state=trash').expect(200)).body.items as { id: string }[];
    expect(trash.map((item) => item.id)).toContain(kept.id);
    expect(await api.prisma.event.count({ where: { id: old.id } })).toBe(0);
    await manager.post(`/admin/events/${kept.id}/restore`).expect(204);
    expect((await manager.get(`/admin/events/${kept.id}`)).body.state).toBe('draft');
  });
});

describe('redaktə', () => {
  it('iki nəfər eyni anda yazanda ikincinin işi birincini silmir', async () => {
    const { id, event } = await draft();
    const { version } = (await manager.get(`/admin/events/${id}`)).body;
    const save = (summary: string) => manager.put(`/admin/events/${id}`, { version, event: { ...event, summary: t(summary) } });
    const results = await Promise.all([save('birinci'), save('ikinci')]);
    expect(results.map((item) => item.status).sort()).toEqual([204, 409]);
  });

  it('eyni adlı tədbirlər ayrı ünvan alır, dəyişiklik jurnala düşür', async () => {
    const title = t('Eyni ad');
    const [a, b] = [await draft({ title }), await draft({ title })];
    expect([a.slug, b.slug]).toEqual(['eyni-ad', 'eyni-ad-2']);
    const admin = await api.signIn('ADMIN');
    const { items } = (await admin.get('/admin/audit?action=event.updated').expect(200)).body;
    expect(items[0]).toMatchObject({ target: 'Eyni ad', before: { summary: { az: '' } }, after: { summary: { az: 'Qısa təsvir' } } });
  });

  it('başqa məkanın zalı seçilmir, tədbiri olan zal və məkan silinmir', async () => {
    const other = (await manager.post('/admin/venues', { name: t('Kitab evi'), address: t('Bakı'), lat: null, lng: null, halls: [{ name: t('Oxu zalı'), capacity: 40 }] }).expect(201)).body.id;
    const { id, event } = await draft();
    await manager.put(`/admin/events/${id}`, { version: 1, event: { ...event, venueId: other } }).expect(400);
    await manager.send('delete', `/admin/venues/${venue.id}`).expect(409);
    const current = (await manager.get(`/admin/venues/${venue.id}`)).body;
    await manager.put(`/admin/venues/${venue.id}`, { ...current, halls: [] }).expect(409);
    await manager.send('delete', `/admin/venues/${other}`).expect(204);
  });

  it('surət qaralamadır, tarixi boşdur', async () => {
    const { id } = await published();
    const copy = (await manager.post(`/admin/events/${id}/copy`).expect(201)).body.id;
    expect((await manager.get(`/admin/events/${copy}`)).body).toMatchObject({ state: 'draft', event: { startsAt: null, description: { az: 'Uzun mətn' } } });
  });
});

describe('axtarış və filtr', () => {
  it('ad, qonaq və məkan üzrə, hərf işarəsinə baxmadan tapır', async () => {
    const speaker = await guest(t('Gülşən Əzizova', 'Гюльшан Азизова'));
    const { slug } = await published({ title: t('Şəhərin işıqları', 'Огни города'), guestIds: [speaker] });
    for (const q of ['seherin', 'ŞƏHƏRİN İŞIQ', 'огни', 'gulsen', 'Азизова', 'yasil teatr isiqlari']) expect(await slugs(`q=${encodeURIComponent(q)}`), q).toContain(slug);
    for (const q of ['yoxdurbele', '%', '_']) expect(await slugs(`q=${encodeURIComponent(q)}`), q).toEqual([]);
  });

  it('tip, format, Bakı günü və keçmiş üzrə süzür', async () => {
    const seminar = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'seminar' } })).id;
    // Bakıda 10 mart 00:30, UTC ilə hələ 9 martdır.
    const night = await published({ typeId: seminar, format: 'ONLINE', venueId: null, hallId: null, startsAt: '2031-03-09T20:30:00Z', endsAt: '2031-03-09T21:30:00Z' });
    expect(await slugs('q=sinaq&type=seminar&format=ONLINE')).toEqual([night.slug]);
    expect(await slugs('q=sinaq&type=seminar&format=LIVE')).toEqual([]);
    expect(await slugs('from=2031-03-10&to=2031-03-10')).toEqual([night.slug]);
    expect(await slugs('from=2031-03-09&to=2031-03-09')).toEqual([]);
    const old = await published({ startsAt: inHours(-5), endsAt: inHours(-3) });
    expect(await slugs('')).not.toContain(old.slug);
    expect(await slugs('q=sinaq&when=past')).toContain(old.slug);
    expect((await visitor().get('/event-types?lang=en').expect(200)).body).toContainEqual({ slug: 'seminar', name: 'Seminar' });
  });

  it('yanlış filtr 400 alır', async () => {
    await visitor().get('/events?format=YOX').expect(400);
    await visitor().get('/events?from=2031-13-40').expect(400);
  });
});

describe('dil', () => {
  it('tərcümə varsa onu, yoxdursa azərbaycancanı verir və dilləri düz göstərir', async () => {
    const { slug } = await published({ title: t('Ad', 'Имя'), summary: t('Qısa', 'Кратко'), description: t('Mətn', 'Текст') });
    expect((await visitor().get(`/events/${slug}?lang=ru`)).body).toMatchObject({ title: 'Имя', locales: ['az', 'ru'], venue: { address: 'Баку, улица Проверки 1', hall: 'Böyük zal' } });
    expect((await visitor().get(`/events/${slug}?lang=en`)).body.title).toBe('Ad');
  });
});

describe('qonaq', () => {
  it('gizli qonaq saytda, tədbirdə və axtarışda görünmür', async () => {
    const id = await guest(t('Gizli Qonaq'), false);
    const { slug } = await published({ guestIds: [id], sessions: [{ startsAt: inHours(48), endsAt: null, title: t('Açılış'), hallId: null, speakerId: id }] });
    await visitor().get('/guests/gizli-qonaq').expect(404);
    expect((await visitor().get(`/events/${slug}`)).text).not.toContain('Gizli');
    expect(await slugs('q=gizli')).toEqual([]);
  });

  it('müqavilə və qonorar yalnız ayrıca icazə ilə görünür və jurnala dəyəri yazılmır', async () => {
    const id = await guest(t('Məşhur Yazıçı'));
    await manager.put(`/admin/guests/${id}/private`, { contract: 'gizli-muqavile', fee: 777_700, technical: 'iki mikrofon' }).expect(204);
    const [editor, admin] = [await api.signIn('CONTENT_EDITOR'), await api.signIn('ADMIN')];
    await editor.get(`/admin/guests/${id}/private`).expect(403);
    for (const response of [await editor.get(`/admin/guests/${id}`), await visitor().get('/guests/meshur-yazici'), await visitor().get('/guests'), await admin.get('/admin/audit')]) expect(response.text).not.toMatch(/gizli-muqavile|777700/);
    expect((await manager.get(`/admin/guests/${id}/private`)).body.fee).toBe(777_700);
  });

  it('tədbiri olan qonaq silinmir', async () => {
    const [busy, free] = [await guest(t('Məşğul')), await guest(t('Boş'))];
    await draft({ guestIds: [busy] });
    await manager.send('delete', `/admin/guests/${busy}`).expect(409);
    await manager.send('delete', `/admin/guests/${free}`).expect(204);
  });
});

describe('şəkil', () => {
  const upload = (data: Buffer, name = 'a.jpg') => manager.send('post', '/admin/media').attach('file', data, name);
  const picture = (width: number, height = 400) => sharp({ create: { width, height, channels: 3, background: '#a01020' } });

  it('ölçülərə bölünür, EXIF silinir, uzun müddət keşlənir', async () => {
    const source = await picture(1200, 800).withExif({ IFD0: { Copyright: 'GIZLI-MUELLIF' } }).jpeg().toBuffer();
    const { body } = await upload(source).expect(201);
    expect(body).toMatchObject({ width: 1200, height: 800, widths: [480, 960, 1200] });
    const file = await visitor().get(`/media/${body.id}/480`).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['cache-control']).toContain('immutable');
    expect((await sharp(file.body).metadata())).toMatchObject({ width: 480, format: 'webp' });
    expect((file.body as Buffer).includes('GIZLI-MUELLIF')).toBe(false);
    await visitor().get(`/media/${body.id}/481`).expect(404);
  });

  it('şəkil olmayan, SVG, kiçik və çox böyük faylı rədd edir', async () => {
    await upload(Buffer.from('<script>alert(1)</script>')).expect(400);
    await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>1</script></svg>')).expect(400);
    await upload(await picture(100, 100).png().toBuffer()).expect(400);
    await upload(Buffer.alloc(9 * 1024 * 1024)).expect(413);
    await manager.post('/admin/media').expect(400);
  });
});

describe('təqvim faylı', () => {
  it('düzgün vaxt və uzun Azərbaycan mətni ilə qurulur', async () => {
    const { slug } = await published({ title: t('Əsər, söhbət; imza'), summary: t('ə'.repeat(200)), startsAt: '2031-05-01T19:00:00+04:00', endsAt: '2031-05-01T21:00:00+04:00' });
    const { text } = await visitor().get(`/events/${slug}/calendar.ics`).expect(200).expect('Content-Type', /text\/calendar/);
    expect(text).toContain('DTSTART:20310501T150000Z');
    expect(text).toContain('SUMMARY:Əsər\\, söhbət\\; imza');
    for (const line of text.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, '')).toContain('ə'.repeat(200));
  });
});
