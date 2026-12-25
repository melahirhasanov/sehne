import { randomUUID } from 'node:crypto';
import { type AdminStage, EMPTY_TEXT, GUEST_HEADER, type GuestMeeting, type HostMeeting, type Localized, type MeetingInput, type StageView } from '@sehne/shared';
import { TokenVerifier } from 'livekit-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiveKitService } from '../src/courses/livekit.service.js';
import { JobsService } from '../src/tickets/jobs.service.js';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
const KEY = 'test-key';
const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const calls: string[] = [];
/** Video serverdə hazırda olanlar */
let present: string[] = [];
const fake = {
  listRooms: async () => [],
  listParticipants: async () => present.map((identity) => ({ identity, tracks: [] })),
  removeParticipant: async (room: string, identity: string) => void calls.push(`remove ${room} ${identity}`),
  mutePublishedTrack: async () => undefined,
  updateParticipant: async () => undefined,
  deleteRoom: async (room: string) => void calls.push(`delete ${room}`),
};
let api: App;
let manager: Client;
let typeId: string;
beforeAll(async () => {
  api = await startApp({ LIVEKIT_URL: 'ws://video.test', LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET });
  api.app.get(LiveKitService).client = fake as never;
  manager = await api.signIn('EVENT_MANAGER');
  typeId = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'seminar' } })).id;
});
afterAll(() => api.app.close());

const t = (az: string): Localized => ({ az, ru: '', en: '' });
const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const tick = () => api.app.get(JobsService).tick();
async function event(startsIn = -1, speakerIds: string[] = []) {
  const { id } = (await manager.post('/admin/events', { title: t(`Canlı sınaq ${randomUUID().slice(0, 8)}`), typeId }).expect(201)).body as { id: string };
  const base = (await manager.get(`/admin/events/${id}`).expect(200)).body.event;
  await manager.put(`/admin/events/${id}`, { version: 0, event: { ...base, summary: t('Qısa'), description: t('Uzun'), format: 'ONLINE', startsAt: at(startsIn), endsAt: at(startsIn + 2) } }).expect(204);
  await manager.post(`/admin/events/${id}/publish`, {}).expect(204);
  if (speakerIds.length) await api.prisma.eventSpeaker.createMany({ data: speakerIds.map((speakerId, position) => ({ eventId: id, speakerId, position })) });
  return { id, slug: base.slug as string, title: base.title.az as string };
}
const live = (id: string, extra = {}) => manager.put(`/admin/events/${id}/live`, { questionsOpen: true, moderated: true, certificates: false, ...extra }).expect(204);
const view = async (http: ReturnType<App['client']>, slug: string) => (await http.get(`/events/${slug}/live`).expect(200)).body as StageView;
const board = async (id: string) => (await manager.get(`/admin/events/${id}/live`).expect(200)).body as AdminStage;

describe('canlı sual və səsvermə', () => {
  it('hesabsız adam anonim sual verir, moderator buraxandan sonra hamı görür', async () => {
    const { id, slug } = await event();
    const [asker, other] = [api.client(), api.client()];
    await asker.post(`/events/${slug}/live/questions`, { text: 'Bağlıdır?' }).expect(409);
    await live(id);
    await asker.post(`/events/${slug}/live/questions`, { text: 'İlk kitabını necə yazdın?' }).expect(204);
    // Öz sualını gözləmədə görür, başqası görmür.
    expect((await view(asker, slug)).questions).toMatchObject([{ status: 'WAITING', mine: true, name: '' }]);
    expect((await view(other, slug)).questions).toEqual([]);
    const [question] = (await board(id)).questions;
    await other.put(`/events/${slug}/live/questions/${question!.id}/vote`, { on: true }).expect(404);
    await manager.put(`/admin/live/questions/${question!.id}`, { status: 'SHOWN' }).expect(204);
    // Eyni adam iki dəfə basanda səs bir qalır.
    for (let index = 0; index < 2; index++) await other.put(`/events/${slug}/live/questions/${question!.id}/vote`, { on: true }).expect(204);
    expect((await view(other, slug)).questions).toMatchObject([{ votes: 1, voted: true, mine: false }]);
    await other.put(`/events/${slug}/live/questions/${question!.id}/vote`, { on: false }).expect(204);
    expect((await view(asker, slug)).questions[0]!.votes).toBe(0);
    // Bazada adamı göstərən heç nə yoxdur, hər tədbirdə iz fərqlidir.
    const row = await api.prisma.eventQuestion.findUniqueOrThrow({ where: { id: question!.id } });
    expect(row.visitor).toMatch(/^[\w-]{20,}$/);
    expect(JSON.stringify(row)).not.toContain('10.0.');
  });

  it('ekranda bir sual olur, gizlədilən yox olur', async () => {
    const { id, slug } = await event();
    await live(id, { moderated: false });
    const http = api.client();
    for (const text of ['Birinci sual', 'İkinci sual']) await http.post(`/events/${slug}/live/questions`, { text }).expect(204);
    const ids = Object.fromEntries((await board(id)).questions.map((row) => [row.text, row.id]));
    await manager.put(`/admin/live/questions/${ids['Birinci sual']}`, { status: 'ON_SCREEN' }).expect(204);
    await manager.put(`/admin/live/questions/${ids['İkinci sual']}`, { status: 'ON_SCREEN' }).expect(204);
    expect((await api.client().get(`/events/${slug}/live/screen`).expect(200)).body).toMatchObject({ question: { text: 'İkinci sual' } });
    expect((await view(http, slug)).questions.map((row) => row.status)).toEqual(['ON_SCREEN', 'ANSWERED']);
    // Səsvermə çıxanda sual çəkilir, sual çıxanda səsvermə çəkilir.
    await manager.post(`/admin/events/${id}/live/polls`, { question: 'Hansı janr?', options: ['Roman', 'Şeir'] }).expect(204);
    const poll = (await board(id)).polls[0]!.id;
    await manager.put(`/admin/live/polls/${poll}/status`, { status: 'OPEN' }).expect(204);
    await manager.put(`/admin/live/polls/${poll}/screen`, { on: true }).expect(204);
    expect((await api.client().get(`/events/${slug}/live/screen`).expect(200)).body).toMatchObject({ question: null, poll: { question: 'Hansı janr?' } });
    await manager.put(`/admin/live/questions/${ids['İkinci sual']}`, { status: 'ON_SCREEN' }).expect(204);
    expect((await api.client().get(`/events/${slug}/live/screen`).expect(200)).body).toMatchObject({ question: { text: 'İkinci sual' }, poll: null });
    await manager.put(`/admin/live/questions/${ids['İkinci sual']}`, { status: 'HIDDEN' }).expect(204);
    expect((await view(http, slug)).questions).toHaveLength(1);
  });

  it('səsvermədə nəticə səs verəndən sonra görünür, fikir dəyişəndə səs ikiləşmir', async () => {
    const { id, slug } = await event();
    await manager.post(`/admin/events/${id}/live/polls`, { question: 'Hansı janr?', options: ['Roman', 'Şeir'] }).expect(204);
    const poll = (await board(id)).polls[0]!.id;
    const [a, b] = [api.client(), api.client()];
    expect((await view(a, slug)).polls).toEqual([]);
    await a.put(`/events/${slug}/live/polls/${poll}/vote`, { option: 0 }).expect(404);
    await manager.put(`/admin/live/polls/${poll}/status`, { status: 'OPEN' }).expect(204);
    await a.put(`/events/${slug}/live/polls/${poll}/vote`, { option: 0 }).expect(204);
    await a.put(`/events/${slug}/live/polls/${poll}/vote`, { option: 1 }).expect(204);
    await a.put(`/events/${slug}/live/polls/${poll}/vote`, { option: 2 }).expect(404);
    expect((await view(a, slug)).polls[0]).toMatchObject({ total: 1, mine: 1, options: [{ votes: 0 }, { votes: 1 }] });
    expect((await view(b, slug)).polls[0]).toMatchObject({ mine: null, options: [{ votes: null }, { votes: null }] });
    await manager.put(`/admin/live/polls/${poll}`, { question: 'Başqa', options: ['x', 'y'] }).expect(409);
    await manager.put(`/admin/live/polls/${poll}/status`, { status: 'CLOSED' }).expect(204);
    await b.put(`/events/${slug}/live/polls/${poll}/vote`, { option: 0 }).expect(409);
    expect((await view(b, slug)).polls[0]).toMatchObject({ open: false, options: [{ votes: 0 }, { votes: 1 }] });
  });

  it('çoxdan bitmiş tədbirdə sual bağlanır', async () => {
    const { id, slug } = await event(-72);
    await live(id);
    await api.client().post(`/events/${slug}/live/questions`, { text: 'Gec oldu?' }).expect(409);
  });
});

/** Dərc olunmuş tədbirə pulsuz bilet. */
async function ticket(eventId: string, slug: string, email: string) {
  const sales = (await manager.get(`/admin/events/${eventId}/sales`).expect(200)).body;
  if (!sales.types.length) await manager.put(`/admin/events/${eventId}/sales`, { mode: 'OPEN', waitlist: false, refundHours: null, questions: [], types: [{ name: t('Pulsuz'), description: EMPTY_TEXT, price: 0, quantity: 50, minPerOrder: 1, maxPerOrder: 5, salesFrom: null, salesTo: null, active: true, withBook: false }] }).expect(204);
  const typeId = (await manager.get(`/admin/events/${eventId}/sales`).expect(200)).body.types[0].id;
  const { token } = (await api.client().post(`/events/${slug}/orders`, { items: [{ typeId, quantity: 1 }], name: 'Leyla Əliyeva', email }).expect(201)).body;
  return (await api.client().get(`/orders/${token}`).expect(200)).body.tickets[0].code as string;
}
const past = (id: string) => api.prisma.event.update({ where: { id }, data: { startsAt: new Date(at(-3)), endsAt: new Date(at(-1)) } });

describe('iştirak sertifikatı', () => {
  it('yalnız gələnə, bir dəfə verilir, hər kəs yoxlaya bilir, ləğvdən sonra PDF bağlanır', async () => {
    const { id, slug, title } = await event(24);
    await live(id, { certificates: true });
    const email = `s-${randomUUID().slice(0, 8)}@sehne.test`;
    const code = await ticket(id, slug, email);
    await ticket(id, slug, `yox-${email}`);
    await api.prisma.ticket.updateMany({ where: { code }, data: { checkedInAt: new Date() } });
    await tick();
    expect(await api.prisma.certificate.count({ where: { ticket: { eventId: id } } })).toBe(0);
    await past(id);
    await tick();
    await tick();
    const rows = await api.prisma.certificate.findMany({ where: { ticket: { eventId: id } } });
    expect(rows).toHaveLength(1);
    const letters = api.letters.filter((item) => item.to === email && item.subject.includes('sertifikat'));
    expect(letters).toHaveLength(1);
    expect(letters[0]!.attachments[0]!.content.subarray(0, 5).toString()).toBe('%PDF-');
    const number = rows[0]!.code;
    expect((await api.client().get(`/certificates/${number}`).expect(200)).body).toMatchObject({ kind: 'EVENT', name: 'Leyla Əliyeva', title, revoked: null });
    expect((await api.client().get(`/certificates/${number}/file.pdf?lang=en`).expect(200)).headers['content-type']).toContain('application/pdf');
    await api.client().get('/certificates/SN-2222-2222-2222').expect(404);
    await manager.post(`/admin/certificates/${number}/revoke`, { reason: 'Ad səhvdir' }).expect(204);
    expect((await api.client().get(`/certificates/${number}`).expect(200)).body.revoked).not.toBeNull();
    await api.client().get(`/certificates/${number}/file.pdf`).expect(409);
  });
});

describe('onlayn görüş', () => {
  const input = (extra: Partial<MeetingInput> = {}): MeetingInput => ({ title: 'Valideyn görüşü', startsAt: at(-0.1), endsAt: at(1), everyone: false, waiting: true, hostIds: [], ...extra });
  const guest = (code: string) => {
    const http = api.client();
    let own = '';
    const send = (method: 'get' | 'post', path = '', body?: object) => http.send(method, `/meet/${code}${path}`, body).set(GUEST_HEADER, own);
    return { send, join: async (name: string) => { own = (await send('post', '/join', { name }).expect(200)).body.guest; }, view: async () => (await send('get').expect(200)).body as GuestMeeting };
  };

  it('qonaq hesabsız girir, aparıcı buraxır, söz verir və çıxarır', async () => {
    const teacher = await api.signIn('TEACHER');
    const { id } = (await manager.post('/admin/meetings', input({ hostIds: [teacher.user.id] })).expect(201)).body;
    const { code } = await api.prisma.meeting.findUniqueOrThrow({ where: { id } });
    const [a, b] = [guest(code), guest(code)];
    expect(await a.view()).toMatchObject({ gate: 'name', phase: 'wait', messages: [] });
    await a.join('Aysel');
    await b.join('Aysel');
    expect(await api.prisma.meetingGuest.count({ where: { meetingId: id } })).toBe(2);
    await a.send('post', '/enter').expect(403);
    await teacher.post(`/meetings/${id}/open`).expect(204);
    const host = async () => (await teacher.get(`/meetings/${id}`).expect(200)).body as HostMeeting;
    const [person] = (await host()).people;
    // Hansı "Aysel"dirsə, onu buraxırıq: qalan yenə qapıdadır.
    await teacher.post(`/meetings/${id}/guests/${person!.id}`, { action: 'admit' }).expect(204);
    const inside = (await a.view()).gate === null ? a : b;
    expect((await (inside === a ? b : a).view()).gate).toBe('waiting');
    const entry = (await inside.send('post', '/enter').expect(200)).body;
    const claims = await new TokenVerifier(KEY, SECRET).verify(entry.token);
    expect(claims.video).toMatchObject({ roomJoin: true, canPublish: false });
    await inside.send('post', '/hand', { up: true }).expect(204);
    expect((await host()).people.find((row) => row.id === person!.id)!.hand).not.toBeNull();
    await teacher.post(`/meetings/${id}/guests/${person!.id}`, { action: 'speak' }).expect(204);
    const speaking = (await inside.send('post', '/enter').expect(200)).body;
    expect((await new TokenVerifier(KEY, SECRET).verify(speaking.token)).video).toMatchObject({ canPublish: true });
    await inside.send('post', '/chat', { text: 'Salam' }).expect(204);
    expect((await host()).messages).toMatchObject([{ name: 'Aysel', text: 'Salam', host: false }]);
    present = [claims.sub!];
    await teacher.post(`/meetings/${id}/guests/${person!.id}`, { action: 'remove' }).expect(204);
    await inside.send('post', '/enter').expect(403);
    expect(calls.includes(`remove meet_${id} ${claims.sub}`)).toBe(true);
    // Kənar müəllim otağı görmür.
    await (await api.signIn('TEACHER')).get(`/meetings/${id}`).expect(404);
    await manager.send('delete', `/admin/meetings/${id}`).expect(409);
    await teacher.post(`/meetings/${id}/close`).expect(204);
    expect(await inside.view()).toMatchObject({ phase: 'over' });
  });

  it('onlayn tədbirə bilet kodu ilə girilir və iştirak yazılır', async () => {
    const { id, slug } = await event(0.5);
    const code = await ticket(id, slug, `onl-${randomUUID().slice(0, 8)}@sehne.test`);
    const seat = guest(code);
    await seat.send('get').expect(404);
    await manager.put(`/admin/events/${id}/meeting`, { on: true, everyone: false, waiting: false, hostIds: [] }).expect(204);
    const room = (await manager.get(`/admin/events/${id}/meeting`).expect(200)).body.room;
    // Görüşün öz kodu ilə biletsiz girmək olmaz.
    const { code: own } = await api.prisma.meeting.findUniqueOrThrow({ where: { id: room.id } });
    await guest(own).send('get').expect(404);
    await manager.post(`/meetings/${room.id}/open`).expect(204);
    expect(await seat.view()).toMatchObject({ gate: 'name', name: 'Leyla Əliyeva', ticket: true, stage: `/tedbirler/${slug}/canli` });
    await seat.join('');
    await seat.send('post', '/enter').expect(200);
    expect((await api.prisma.ticket.findUniqueOrThrow({ where: { code } })).joinedAt).not.toBeNull();
    await manager.put(`/admin/events/${id}/meeting`, { on: false, everyone: false, waiting: false, hostIds: [] }).expect(409);
  });
});

describe('kimi görmək istəyirsən', () => {
  it('ad yoxlanandan sonra görünür, tədbir açılanda e-poçta xəbər gedir və e-poçt silinir', async () => {
    const name = `Qonaq ${randomUUID().slice(0, 6)}`;
    const email = `istek-${randomUUID().slice(0, 8)}@sehne.test`;
    const [a, b] = [api.client(), api.client()];
    expect((await a.post('/wishes', { name, email, lang: 'az' }).expect(200)).body).toEqual({ status: 'WAITING' });
    const wish = await api.prisma.wish.findFirstOrThrow({ where: { name } });
    await b.put(`/wishes/${wish.id}/vote`, { email: '', lang: 'az' }).expect(404);
    const speaker = await api.prisma.speaker.create({ data: { links: {}, slug: `q-${wish.id}`, name: t(name), role: t('Yazıçı'), bio: EMPTY_TEXT, searchText: name.toLowerCase(), visible: true } });
    await manager.put(`/admin/wishes/${wish.id}`, { name, status: 'SHOWN', speakerId: speaker.id }).expect(204);
    // Eyni ad başqa yazılışla gəlsə, yeni sətir yaranmır.
    expect((await b.post('/wishes', { name: `  ${name.toUpperCase()} `, email: '', lang: 'ru' }).expect(200)).body).toEqual({ status: 'SHOWN' });
    const mine = ((await b.get('/wishes').expect(200)).body as { id: string }[]).find((row) => row.id === wish.id);
    expect(mine).toMatchObject({ votes: 2, voted: true, event: null });
    await tick();
    expect(api.letters.filter((item) => item.to === email)).toHaveLength(0);
    const { slug } = await event(48, [speaker.id]);
    await tick();
    await tick();
    const letters = api.letters.filter((item) => item.to === email);
    expect(letters).toHaveLength(1);
    expect(letters[0]!.text).toContain(`/tedbirler/${slug}`);
    expect(await api.prisma.wishVote.count({ where: { email } })).toBe(0);
  });
});
