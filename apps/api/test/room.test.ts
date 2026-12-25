import { createHash } from 'node:crypto';
import { DEFAULT_POLICY } from '@sehne/shared';
import { AccessToken, TokenVerifier, TrackSource } from 'livekit-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiveKitService } from '../src/courses/livekit.service.js';
import { RecordingsService } from '../src/courses/recordings.service.js';
import { RoomService } from '../src/courses/room.service.js';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
const KEY = 'test-key';
const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const DEVICE = 'abcd1234';
const MIN = 60_000;
const at = (minutes: number) => new Date(Date.now() + minutes * MIN);

/** LiveKit-in yerinə: kim hansı otaqdadır və ona nə əmr verilib. */
type Person = { sid: string; identity: string; joinedAtMs: bigint; joinedAt: bigint; tracks: { sid: string; source: TrackSource; muted: boolean }[] };
const inRooms = new Map<string, Person[]>();
let calls: { name: string; room: string; identity?: string; more?: unknown }[] = [];
const called = (name: string, room: string) => calls.filter((call) => call.name === name && call.room === room);
const fake = {
  listRooms: async (names?: string[]) => [...inRooms.keys()].filter((name) => !names || names.includes(name)).map((name) => ({ name })),
  listParticipants: async (room: string) => inRooms.get(room) ?? [],
  removeParticipant: async (room: string, identity: string) => { calls.push({ name: 'remove', room, identity }); inRooms.set(room, (inRooms.get(room) ?? []).filter((person) => person.identity !== identity)); },
  mutePublishedTrack: async (room: string, identity: string, sid: string) => { calls.push({ name: 'mute', room, identity, more: sid }); },
  updateParticipant: async (room: string, identity: string, options: unknown) => { calls.push({ name: 'allow', room, identity, more: options }); },
  deleteRoom: async (room: string) => { calls.push({ name: 'delete', room }); inRooms.delete(room); },
};

let api: App;
let teacher: Client;
let manager: Client;
let outsider: Client;
let sequence = 0;
beforeAll(async () => {
  api = await startApp({ LIVEKIT_URL: 'ws://video.test', LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET });
  api.app.get(LiveKitService).client = fake as never;
  [teacher, manager, outsider] = await Promise.all([api.signIn('TEACHER'), api.signIn('COURSE_MANAGER'), api.signIn('TEACHER')]);
});
afterAll(() => api.app.close());

async function setup(count = 2, from = -5, to = 55) {
  const students = await Promise.all(Array.from({ length: count }, () => api.signIn('STUDENT')));
  const course = await manager.post('/admin/courses', { name: 'İngilis dili', description: '' }).expect(201);
  const group = (await manager.post(`/admin/courses/${course.body.id}/groups`, { name: 'B1', startsOn: at(-90_000).toISOString().slice(0, 10), endsOn: at(90_000).toISOString().slice(0, 10), teacherIds: [teacher.user.id], schedule: [], policy: DEFAULT_POLICY, archived: false }).expect(201)).body.id as string;
  if (count) await manager.post(`/admin/groups/${group}/students`, { studentIds: students.map((item) => item.user.id) }).expect(204);
  const id = (await teacher.post(`/teacher/groups/${group}/lessons`, { startsAt: at(from).toISOString(), endsAt: at(to).toISOString(), topic: 'Speaking', note: '', place: '', link: '', cancelled: false }).expect(201)).body.id as string;
  return { id, group, students: students as [Client, Client, ...Client[]] };
}
const enter = (client: Client, id: string, extra: object = {}) => client.post(`/lessons/${id}/room/enter`, { device: DEVICE, ...extra });
const view = async (client: Client, id: string) => (await client.get(`/lessons/${id}/room`).expect(200)).body;
const settings = (id: string, extra: object) => teacher.put(`/teacher/lessons/${id}/room/settings`, { locked: false, waiting: false, studentShare: false, studentDraw: true, board: false, ...extra }).expect(204);
const grants = async (token: string) => (await new TokenVerifier(KEY, SECRET).verify(token)) as { sub?: string; exp?: number; video?: Record<string, unknown> };
const person = (client: Client, extra: Partial<Person> & { device?: string } = {}): Person => ({ sid: `PA_${++sequence}_${process.pid}`, identity: `${client.user.id}_${extra.device ?? DEVICE}`, joinedAt: BigInt(Math.floor(Date.now() / 1000)), joinedAtMs: BigInt(Date.now()), tracks: [], ...extra });
async function webhook(event: string, room: string, who: Person, options: { secret?: string; at?: Date } = {}) {
  const body = JSON.stringify({ event, id: `EV_${++sequence}`, createdAt: String(Math.floor((options.at ?? new Date()).getTime() / 1000)), room: { name: room }, participant: { sid: who.sid, identity: who.identity, joinedAt: String(who.joinedAt), joinedAtMs: String(who.joinedAtMs) } });
  const token = new AccessToken(KEY, options.secret ?? SECRET);
  token.sha256 = createHash('sha256').update(body).digest('base64');
  // Video serverin Origin başlığı olmur.
  return api.client().send('post', '/lessons/webhook').unset('Origin').set('Content-Type', 'application/webhook+json').set('Authorization', await token.toJwt()).send(body);
}
const join = async (id: string, client: Client, room = 0, extra: Parameters<typeof person>[1] = {}) => {
  const who = person(client, extra);
  const name = `lesson_${id}_${room}`;
  inRooms.set(name, [...(inRooms.get(name) ?? []), who]);
  await webhook('participant_joined', name, who).then((response) => expect(response.status).toBe(204));
  return who;
};

describe('otağa giriş', () => {
  it('token yalnız açıq otağa, qrupun üzvünə, qısa müddətə və rola uyğun verilir', async () => {
    const { id, students: [a] } = await setup();
    const stranger = await api.signIn('STUDENT');
    expect((await enter(a, id).expect(200)).body).toEqual({ gate: 'waiting' });
    await enter(teacher, id).expect(409);
    await a.post(`/teacher/lessons/${id}/room/open`).expect(403);
    await outsider.post(`/teacher/lessons/${id}/room/open`).expect(404);
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);

    const mine = (await enter(a, id).expect(200)).body;
    const token = await grants(mine.token);
    expect(mine).toMatchObject({ gate: null, url: 'ws://video.test', room: 0 });
    expect(token.sub).toBe(`${a.user.id}_${DEVICE}`);
    expect(token.exp! * 1000 - Date.now()).toBeLessThan(61_000);
    expect(token.video).toMatchObject({ room: `lesson_${id}_0`, roomJoin: true, canPublishSources: ['camera', 'microphone'] });
    expect(token.video).not.toHaveProperty('roomAdmin');
    expect((await grants((await enter(teacher, id).expect(200)).body.token)).video).toMatchObject({ canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'] });

    for (const client of [stranger, outsider]) {
      await enter(client, id).expect(404);
      await client.get(`/lessons/${id}/room`).expect(404);
      await client.get(`/lessons/${id}/room/chat`).expect(404);
      await client.get(`/lessons/${id}/room/board`).expect(404);
      await client.post(`/lessons/${id}/room/chat`, { room: 0, text: 'Salam' }).expect(404);
    }
    await stranger.get(`/student/lessons/${id}`).expect(404);
    const seen = await view(a, id);
    expect(seen).toMatchObject({ role: 'student', phase: 'open', people: [], quizzes: [] });
  });

  it('otaq çox tez, ləğv olunmuş və bitmiş dərsdə açılmır', async () => {
    const early = await setup(0, 45, 90);
    expect((await teacher.post(`/teacher/lessons/${early.id}/room/open`).expect(409)).body.code).toBe('ROOM_EARLY');
    const over = await setup(0, -200, -100);
    expect((await teacher.post(`/teacher/lessons/${over.id}/room/open`).expect(409)).body.code).toBe('ROOM_CLOSED');
    const off = await setup(0);
    await api.prisma.lesson.update({ where: { id: off.id }, data: { cancelled: true } });
    await teacher.post(`/teacher/lessons/${off.id}/room/open`).expect(409);
  });

  it('iki cihazdan eyni anda ilk giriş xəta vermir', async () => {
    const { id, students: [a] } = await setup(1);
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    const replies = await Promise.all(Array.from({ length: 5 }, (_, index) => enter(a, id, { device: `0000000${index}` })));
    expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200, 200, 200]);
  });

  it('gözləmə, kilid və çıxarma', async () => {
    const { id, students: [a, b] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await settings(id, { waiting: true });
    expect((await enter(a, id)).body).toEqual({ gate: 'waiting' });
    await a.post(`/lessons/${id}/room/chat`, { room: 0, text: 'Məni burax' }).expect(403);
    expect((await view(teacher, id)).people.find((item: { id: string }) => item.id === a.user.id)).toMatchObject({ waiting: true });
    await teacher.post(`/teacher/lessons/${id}/room/admit`, { studentId: a.user.id }).expect(204);
    expect((await enter(a, id)).body.gate).toBeNull();

    // Kilidlənmiş otağa yeni adam girmir, içəridəki bağlantısı kəsilsə qayıda bilir.
    await settings(id, { locked: true });
    expect((await enter(b, id)).body).toEqual({ gate: 'locked' });
    expect((await enter(a, id)).body.gate).toBeNull();

    await join(id, a);
    calls = [];
    await teacher.post(`/teacher/lessons/${id}/room/remove`, { studentId: a.user.id }).expect(204);
    expect(called('remove', `lesson_${id}_0`)).toHaveLength(1);
    expect((await enter(a, id)).body).toEqual({ gate: 'removed' });
    await a.get(`/lessons/${id}/room/chat`).expect(403);
    // Köhnə tokenlə qoşulsa da, dərhal çıxarılır və davamiyyətə düşmür.
    calls = [];
    const again = await join(id, a);
    expect(called('remove', `lesson_${id}_0`)).toMatchObject([{ identity: again.identity }]);
    expect(await api.prisma.lessonPresence.count({ where: { sid: again.sid } })).toBe(0);
    await teacher.post(`/teacher/lessons/${id}/room/remove`, { studentId: outsider.user.id }).expect(404);
  });

  it('hamını səssiz etmək müəllimə toxunmur', async () => {
    const { id, students: [a] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await enter(a, id);
    const mic = (sid: string) => ({ tracks: [{ sid, source: TrackSource.MICROPHONE, muted: false }, { sid: `${sid}-cam`, source: TrackSource.CAMERA, muted: false }] });
    await join(id, a, 0, mic('TR_a'));
    await join(id, teacher, 0, mic('TR_t'));
    calls = [];
    await teacher.post(`/teacher/lessons/${id}/room/mute`, { studentId: null }).expect(204);
    expect(called('mute', `lesson_${id}_0`)).toMatchObject([{ more: 'TR_a' }]);
  });
});

describe('dərsin içi', () => {
  it('kiçik qrup ayrıca otaqdır, yazışma və lövhə başqasına görünmür, geri çağırış hamını qaytarır', async () => {
    const { id, students: [a, b] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await Promise.all([enter(a, id), enter(b, id)]);
    await teacher.put(`/teacher/lessons/${id}/room/breakouts`, { rooms: [[a.user.id], [b.user.id]] }).expect(204);
    expect((await enter(a, id)).body.room).toBe(1);
    // Şagird otağı özü seçə bilmir.
    expect((await enter(a, id, { room: 2 })).body.room).toBe(1);
    expect((await enter(teacher, id, { room: 2 })).body.room).toBe(2);
    await a.post(`/lessons/${id}/room/chat`, { room: 1, text: 'Birinci qrup' }).expect(204);
    await a.post(`/lessons/${id}/room/chat`, { room: 2, text: 'Başqa qrup' }).expect(403);
    await b.get(`/lessons/${id}/room/chat?room=1`).expect(403);
    await b.get(`/lessons/${id}/room/board?room=1`).expect(403);
    expect((await teacher.get(`/lessons/${id}/room/chat?room=1`).expect(200)).body).toMatchObject([{ text: 'Birinci qrup', mine: false, teacher: false }]);
    await join(id, a, 1);
    calls = [];
    await teacher.put(`/teacher/lessons/${id}/room/breakouts`, { rooms: [] }).expect(204);
    expect(called('delete', `lesson_${id}_1`)).toHaveLength(1);
    expect((await enter(a, id)).body.room).toBe(0);
    await teacher.put(`/teacher/lessons/${id}/room/breakouts`, { rooms: [[outsider.user.id]] }).expect(409);
    await teacher.put(`/teacher/lessons/${id}/room/breakouts`, { rooms: [[a.user.id], [a.user.id]] }).expect(400);
  });

  it('əl, sorğu: nəticə səs verəndən sonra, adsız görünür', async () => {
    const { id, students: [a, b] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await Promise.all([enter(a, id), enter(b, id)]);
    await a.post(`/lessons/${id}/room/hand`, { up: true }).expect(204);
    expect(await view(b, id)).toMatchObject({ hands: [{ id: a.user.id }], myHand: false });
    await teacher.post(`/teacher/lessons/${id}/room/lower`, { studentId: a.user.id }).expect(204);
    expect((await view(a, id)).myHand).toBe(false);

    await teacher.post(`/teacher/lessons/${id}/room/polls`, { question: 'Aydındır?', options: ['Hə', 'Yox'] }).expect(204);
    const { poll } = await view(a, id);
    expect(poll.options).toEqual([{ text: 'Hə', votes: null }, { text: 'Yox', votes: null }]);
    await a.post(`/polls/${poll.id}/vote`, { option: 1 }).expect(204);
    await a.post(`/polls/${poll.id}/vote`, { option: 0 }).expect(204);
    await a.post(`/polls/${poll.id}/vote`, { option: 5 }).expect(400);
    await outsider.post(`/polls/${poll.id}/vote`, { option: 0 }).expect(404);
    expect((await view(a, id)).poll).toMatchObject({ mine: 0, total: 1, options: [{ votes: 1 }, { votes: 0 }] });
    expect((await view(b, id)).poll.options[0].votes).toBeNull();
    await outsider.post(`/teacher/polls/${poll.id}/end`).expect(404);
    await teacher.post(`/teacher/polls/${poll.id}/end`).expect(204);
    await b.post(`/polls/${poll.id}/vote`, { option: 0 }).expect(409);
    expect((await view(b, id)).poll).toMatchObject({ closed: true, options: [{ votes: 1 }, { votes: 0 }] });
    await teacher.post(`/teacher/polls/${poll.id}/end`).expect(204);
    expect((await view(b, id)).poll).toBeNull();
  });

  it('lövhə: yeni versiya qalır, köhnəsi onu əvəz etmir, link və şəkil düşmür', async () => {
    const { id, students: [a] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await enter(a, id);
    const shape = (version: number, extra: object = {}) => ({ id: 'e1', type: 'rectangle', version, versionNonce: 5, x: version, ...extra });
    const draw = (client: Client, ...elements: object[]) => client.post(`/lessons/${id}/room/board`, { room: 0, elements });
    await draw(teacher, shape(3)).expect(204);
    await draw(a, shape(2), { ...shape(1), id: 'e2', link: 'javascript:alert(1)' }).expect(204);
    const board = (await a.get(`/lessons/${id}/room/board`).expect(200)).body;
    expect(board.elements).toMatchObject([{ id: 'e1', x: 3 }, { id: 'e2', link: null }]);
    expect((await a.get(`/lessons/${id}/room/board?after=${board.revision}`)).body.elements).toEqual([]);
    await draw(a, shape(9, { type: 'embeddable' })).expect(400);
    await settings(id, { studentDraw: false });
    await draw(a, shape(9)).expect(403);
    await draw(teacher, shape(9)).expect(204);
  });

  it('dərsdən yalnız bu qrupun canlı quizi açılır', async () => {
    const { id, group, students: [a] } = await setup();
    const other = await setup(0);
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    const quiz = async (groupId: string, mode = 'LIVE') => {
      const work = await api.prisma.assignment.create({ data: { groupId, title: 'Test', text: '', category: 'QUIZ', online: true, dueAt: at(10), maxPoints: 1, latePolicy: 'CLOSED', latePenalty: 0, rubric: [], publishedAt: new Date() } });
      await api.prisma.quiz.create({ data: { id: work.id, mode: mode as 'LIVE', attempts: 1, shuffleQuestions: false, shuffleOptions: false, proctor: false, teams: 0, goal: 0, pools: [] } });
      return work.id;
    };
    const [mine, foreign] = [await quiz(group), await quiz(other.group)];
    await teacher.put(`/teacher/lessons/${id}/room/quiz`, { quizId: foreign }).expect(409);
    await teacher.put(`/teacher/lessons/${id}/room/quiz`, { quizId: mine }).expect(204);
    expect(await view(a, id)).toMatchObject({ quiz: { id: mine, name: 'Test' }, quizzes: [] });
    expect((await view(teacher, id)).quizzes).toEqual([{ id: mine, name: 'Test' }]);
  });
});

describe('avtomatik davamiyyət', () => {
  const roster = async (id: string) => (await teacher.get(`/teacher/lessons/${id}`).expect(200)).body;
  const of = (data: { roster: { id: string }[] }, client: Client) => data.roster.find((item) => item.id === client.user.id);

  it('imzasız və yad imzalı xəbər qəbul olunmur', async () => {
    const { id, students: [a] } = await setup();
    const response = await webhook('participant_joined', `lesson_${id}_0`, person(a), { secret: 'yad-sirr-0123456789abcdef0123456789abcdef' });
    expect(response.status).toBe(401);
    await api.client().send('post', '/lessons/webhook').unset('Origin').set('Content-Type', 'application/webhook+json').send('{}').expect(401);
    expect(await api.prisma.lessonPresence.count({ where: { lessonId: id } })).toBe(0);
  });

  it('gec gələn "gecikdi" təklif olunur, müəllim təsdiqləyir və düzəldir, dəyişiklik saxlanır', async () => {
    const { id, students: [onTime, late, absent] } = await setup(3, -40, 20) as unknown as { id: string; students: [Client, Client, Client] };
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await api.prisma.lesson.update({ where: { id }, data: { roomOpenedAt: at(-45) } });
    await Promise.all([enter(onTime, id), enter(late, id)]);
    await api.prisma.lessonGuest.updateMany({ where: { lessonId: id }, data: { askedAt: null } });
    const name = `lesson_${id}_0`;
    const early = { joinedAtMs: BigInt(at(-41).getTime()), joinedAt: BigInt(Math.floor(at(-41).getTime() / 1000)) };
    const slow = { joinedAtMs: BigInt(at(-25).getTime()), joinedAt: BigInt(Math.floor(at(-25).getTime() / 1000)) };
    const first = await join(id, onTime, 0, early);
    // İkinci cihaz vaxtı ikiqat artırmır.
    await join(id, onTime, 0, { ...early, device: 'phone123' });
    // Çıxış xəbəri girişdən əvvəl gəlir.
    const who = person(late, slow);
    expect((await webhook('participant_left', name, who)).status).toBe(204);
    expect((await webhook('participant_joined', name, who)).status).toBe(204);
    expect(await api.prisma.lessonPresence.findUnique({ where: { sid: who.sid } })).toMatchObject({ leftAt: expect.any(Date) });
    expect(of(await roster(id), onTime)).toMatchObject({ status: null, suggestion: null, presence: { minutes: 40, percent: 100 } });
    expect((await webhook('participant_left', name, first)).status).toBe(204);

    await outsider.post(`/teacher/lessons/${id}/room/close`).expect(404);
    await teacher.post(`/teacher/lessons/${id}/room/close`).expect(204);
    const data = await roster(id);
    expect(of(data, onTime)).toMatchObject({ suggestion: 'PRESENT' });
    expect(of(data, late)).toMatchObject({ suggestion: 'LATE', status: null });
    expect(of(data, absent)).toMatchObject({ suggestion: 'ABSENT' });
    expect((await view(onTime, id)).phase).toBe('over');
    await enter(onTime, id).expect(409);

    const marks = (list: [Client, string][]) => teacher.put(`/teacher/lessons/${id}/attendance`, { marks: list.map(([client, status]) => ({ studentId: client.user.id, status })) }).expect(204);
    await marks([[onTime, 'PRESENT'], [late, 'LATE'], [absent, 'ABSENT']]);
    await marks([[late, 'PRESENT']]);
    expect((await roster(id)).history[0]).toMatchObject({ by: 'Test TEACHER', name: 'Test STUDENT', from: 'LATE', to: 'PRESENT' });

    // Qayıb səbəb göndərir, müəllim qəbul edir.
    await absent.post(`/student/lessons/${id}/reason`, { text: 'Xəstə idim' }).expect(204);
    await onTime.post(`/student/lessons/${id}/reason`, { text: 'Xəstə idim' }).expect(409);
    await outsider.post(`/teacher/lessons/${id}/reasons/${absent.user.id}`, { accept: true }).expect(404);
    await teacher.post(`/teacher/lessons/${id}/reasons/${absent.user.id}`, { accept: true }).expect(204);
    expect((await absent.get(`/student/lessons/${id}`).expect(200)).body).toMatchObject({ attendance: 'EXCUSED', reason: { state: 'ACCEPTED' }, canExplain: false });
  });

  it('dəqiqəlik yoxlama itən xəbərləri düzəldir və vaxtı bitən otağı bağlayır', async () => {
    const { id, students: [a, b] } = await setup();
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await Promise.all([enter(a, id), enter(b, id)]);
    // a-nın girişi heç gəlməyib, b-nin çıxışı itib.
    const silent = person(a);
    const ghost = await join(id, b);
    inRooms.set(`lesson_${id}_0`, [silent]);
    await api.app.get(RoomService).reconcile(true);
    expect(await api.prisma.lessonPresence.findUnique({ where: { sid: silent.sid } })).toMatchObject({ leftAt: null });
    expect(await api.prisma.lessonPresence.findUnique({ where: { sid: ghost.sid } })).toMatchObject({ leftAt: ghost && expect.any(Date) });

    await api.prisma.lesson.update({ where: { id }, data: { startsAt: at(-200), endsAt: at(-61) } });
    await api.app.get(RoomService).reconcile(true);
    expect(await api.prisma.lesson.findUnique({ where: { id } })).toMatchObject({ roomClosedAt: expect.any(Date) });
    expect(await api.prisma.lessonPresence.count({ where: { lessonId: id, leftAt: null } })).toBe(0);
  });

  it('QR: kod 15 saniyədən bir dəyişir, köhnə və yad kod keçmir', async () => {
    const { id, students: [a, b] } = await setup(2, -20, 30);
    const stranger = await api.signIn('STUDENT');
    await outsider.post(`/teacher/lessons/${id}/qr`).expect(404);
    const qr = (await teacher.post(`/teacher/lessons/${id}/qr`).expect(200)).body;
    const code = new URL(qr.url).searchParams.get('kod')!;
    expect(qr).toMatchObject({ scanned: [], total: 2 });
    expect(qr.seconds).toBeLessThanOrEqual(15);
    const scan = (client: Client, value: string) => client.post('/student/attendance/scan', { code: value });
    expect((await scan(a, code).expect(200)).body).toMatchObject({ lesson: { id }, status: 'LATE' });
    await scan(stranger, code).expect(404);
    const [lesson, step, signature] = code.split('.');
    await scan(b, `${lesson}.${Number(step) + 1}.${signature}`).expect(400);
    const now = Date.now;
    Date.now = () => now() + 45_000;
    try {
      expect((await scan(b, code).expect(410)).body.code).toBe('CODE_EXPIRED');
    } finally {
      Date.now = now;
    }
    expect((await teacher.post(`/teacher/lessons/${id}/qr`).expect(200)).body.scanned).toEqual([{ id: a.user.id, name: 'Test STUDENT' }]);
    expect(of(await roster(id), a)).toMatchObject({ suggestion: 'LATE', presence: { via: 'qr' } });
  });
});

describe('dərsin yazısı', () => {
  const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('birinci')]);
  const chunk = (client: Client, id: string, index: number, data: Buffer) => client.send('post', `/teacher/recordings/${id}/chunks/${index}`).attach('file', data, 'hisse.webm');

  it('yazı yalnız qrupa açılır, link adama bağlıdır', async () => {
    const { id, group, students: [a, b] } = await setup();
    const stranger = await api.signIn('STUDENT');
    await teacher.post(`/teacher/lessons/${id}/recordings`).expect(409);
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await outsider.post(`/teacher/lessons/${id}/recordings`).expect(404);
    const recording = (await teacher.post(`/teacher/lessons/${id}/recordings`).expect(201)).body.id as string;
    await teacher.post(`/teacher/lessons/${id}/recordings`).expect(409);
    expect((await view(a, id)).recording).toMatchObject({ startedAt: expect.any(String) });

    await chunk(teacher, recording, 0, Buffer.from('<html>')).expect(400);
    await chunk(outsider, recording, 0, WEBM).expect(404);
    await chunk(teacher, recording, 0, WEBM).expect(204);
    await chunk(teacher, recording, 2, Buffer.from('üçüncü')).expect(409);
    await chunk(teacher, recording, 1, Buffer.from('-ikinci')).expect(204);
    await chunk(teacher, recording, 1, Buffer.from('-ikinci')).expect(204);
    // Bitməyən yazıya baxmaq olmur.
    await a.get(`/recordings/${recording}/link`).expect(404);
    await teacher.post(`/teacher/recordings/${recording}/stop`).expect(204);
    await chunk(teacher, recording, 2, Buffer.from('sonra')).expect(409);
    expect((await view(a, id)).recording).toBeNull();

    expect((await a.get(`/student/lessons/${id}`).expect(200)).body.recordings).toMatchObject([{ id: recording, ready: true }]);
    for (const client of [stranger, outsider]) await client.get(`/recordings/${recording}/link`).expect(404);
    const open = async (client: Client) => ((await client.get(`/recordings/${recording}/link`).expect(200)).body.url as string).replace('/api/v1', '');
    const link = await open(a);
    const file = await a.get(link).expect(200);
    expect(file.headers['content-type']).toContain('video/webm');
    expect(Buffer.from(file.body).toString('latin1')).toContain('birinci-ikinci');
    await a.get(link).set('Range', 'bytes=0-3').expect(206);
    // Dosta göndərilən link nə onun hesabında, nə də girişsiz açılır.
    await api.client().get(link).expect(401);
    await b.get(link).expect(404);
    await b.get(link.replace(a.user.id, b.user.id)).expect(404);
    // Qrupdan çıxan şagirdin əvvəl aldığı link də işləmir.
    await api.prisma.enrollment.update({ where: { groupId_studentId: { groupId: group, studentId: a.user.id } }, data: { leftAt: new Date() } });
    await a.get(link).expect(404);
    await outsider.send('delete', `/teacher/recordings/${recording}`).expect(404);
    await teacher.send('delete', `/teacher/recordings/${recording}`).expect(204);
    await b.get(`/recordings/${recording}/link`).expect(404);
  });

  it('valideyn razılıq verməyibsə, yazı vaxtı şagird yalnız dinləyir', async () => {
    const { id, students: [child, adult] } = await setup();
    const [parent, other] = await Promise.all([api.signIn('PARENT'), api.signIn('PARENT')]);
    await api.prisma.parentStudent.create({ data: { parentId: parent.user.id, studentId: child.user.id } });
    await teacher.post(`/teacher/lessons/${id}/room/open`).expect(204);
    await Promise.all([enter(child, id), enter(adult, id)]);
    await join(id, child);
    await join(id, adult);
    expect((await view(teacher, id)).people.find((item: { id: string }) => item.id === child.user.id)).toMatchObject({ noConsent: true });
    calls = [];
    const recording = (await teacher.post(`/teacher/lessons/${id}/recordings`).expect(201)).body.id as string;
    const rights = (client: Client) => called('allow', `lesson_${id}_0`).findLast((call) => call.identity!.startsWith(client.user.id))?.more;
    expect(rights(child)).toMatchObject({ permission: { canPublish: false } });
    expect(rights(adult)).toMatchObject({ permission: { canPublish: true } });
    expect((await view(child, id)).listenOnly).toBe(true);
    expect((await grants((await enter(child, id)).body.token)).video).toMatchObject({ canPublish: false });

    await other.put(`/parent/children/${child.user.id}/consent`, { allowed: true }).expect(404);
    await parent.put(`/parent/children/${child.user.id}/consent`, { allowed: true }).expect(204);
    expect((await parent.get(`/parent/children/${child.user.id}`).expect(200)).body.consent).toBe(true);
    expect(rights(child)).toMatchObject({ permission: { canPublish: true } });
    await parent.put(`/parent/children/${child.user.id}/consent`, { allowed: false }).expect(204);
    expect(rights(child)).toMatchObject({ permission: { canPublish: false } });

    // Müəllimin brauzeri bağlanıbsa, yazı özü bitir və hamının icazəsi qayıdır.
    await chunk(teacher, recording, 0, WEBM).expect(204);
    await api.prisma.recording.update({ where: { id: recording }, data: { touchedAt: at(-3) } });
    await api.app.get(RecordingsService).sweep();
    expect((await view(child, id))).toMatchObject({ recording: null, listenOnly: false });
    expect(rights(child)).toMatchObject({ permission: { canPublish: true } });
  });
});
