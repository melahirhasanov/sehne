import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { type CreateOrder, EMPTY_TEXT, LIVE_CHANGED, LIVE_JOIN, LIVE_PATH, type Localized, type MySigning, type OrderView, type SigningBoard, type SigningScreen } from '@sehne/shared';
import { io } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService } from '../src/tickets/jobs.service.js';
import { startApp } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
let manager: Awaited<ReturnType<typeof api.signIn>>;
let gate: Awaited<ReturnType<typeof api.signIn>>;
let typeId: string;
beforeAll(async () => {
  api = await startApp();
  [manager, gate] = await Promise.all([api.signIn('EVENT_MANAGER'), api.signIn('CHECKIN_STAFF')]);
  typeId = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'imza-gunu' } })).id;
});
afterAll(() => api.app.close());

const t = (az: string): Localized => ({ az, ru: '', en: '' });
const HOUR = 3_600_000;
const tick = () => api.app.get(JobsService).tick();

/** İki vaxtlı imza günü. */
async function signing({ capacities = [3, 3], arrivedOnly = false, quantity = 50, price = 0, mode = 'OPEN' }: { capacities?: number[]; arrivedOnly?: boolean; quantity?: number; price?: number; mode?: 'OPEN' | 'APPROVAL' } = {}) {
  const start = Date.now() + 72 * HOUR;
  const { id } = (await manager.post('/admin/events', { title: t(`İmza sınağı ${randomUUID().slice(0, 8)}`), typeId }).expect(201)).body as { id: string };
  const base = (await manager.get(`/admin/events/${id}`).expect(200)).body.event;
  const event = { ...base, summary: t('Qısa'), description: t('Uzun'), format: 'ONLINE', startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * HOUR).toISOString() };
  await manager.put(`/admin/events/${id}`, { version: 0, event }).expect(204);
  await manager.post(`/admin/events/${id}/publish`, {}).expect(204);
  const type = { name: t('Adi'), description: EMPTY_TEXT, price, quantity, minPerOrder: 1, maxPerOrder: 5, salesFrom: null, salesTo: null, active: true, withBook: true };
  await manager.put(`/admin/events/${id}/sales`, { mode, waitlist: true, refundHours: 24, questions: [], types: [type] }).expect(204);
  const slots = capacities.map((capacity, index) => ({ startsAt: new Date(start + index * HOUR / 2).toISOString(), endsAt: new Date(start + (index + 1) * HOUR / 2).toISOString(), capacity }));
  await manager.put(`/admin/events/${id}/signing`, { arrivedOnly, slots }).expect(204);
  const saved = (await manager.get(`/admin/events/${id}/signing`).expect(200)).body;
  const sales = (await manager.get(`/admin/events/${id}/sales`).expect(200)).body;
  return { id, slug: base.slug as string, event, slots: saved.slots as { id: string; startsAt: string; endsAt: string; capacity: number }[], type: sales.types[0].id as string };
}
type Day = Awaited<ReturnType<typeof signing>>;
const order = (day: Day, slot: number | null, quantity = 1, extra: Partial<CreateOrder> = {}) =>
  api.client().post(`/events/${day.slug}/orders`, { items: [{ typeId: day.type, quantity }], name: 'Aynur Alıcı', email: `imza-${randomUUID().slice(0, 8)}@sehne.test`, slotId: slot === null ? null : day.slots[slot]!.id, ...extra });
const see = async (token: string) => (await api.client().get(`/orders/${token}`).expect(200)).body as OrderView;
async function bought(day: Day, slot: number, quantity = 1, extra: Partial<CreateOrder> = {}) {
  const { token } = (await order(day, slot, quantity, extra).expect(201)).body as { token: string };
  return { token, view: await see(token) };
}
const takenOf = async (day: Day) => (await api.prisma.signingSlot.findMany({ where: { eventId: day.id }, orderBy: { startsAt: 'asc' } })).map((slot) => slot.taken);
const mine = async (code: string) => (await api.client().get(`/tickets/${code}/signing`).expect(200)).body.signing as MySigning;
const board = async (day: Day) => (await gate.get(`/admin/signing/${day.id}`).expect(200)).body as SigningBoard;
const next = (day: Day, current: string | null, skip = false) => gate.post(`/admin/signing/${day.id}/next`, { current, skip });

describe('imza vaxtı', () => {
  it('vaxt seçmədən bilet alınmır', async () => {
    const day = await signing();
    const { body } = await order(day, null).expect(400);
    expect(body.fields.slotId).toBeTruthy();
    const other = await signing();
    await order(day, null, 1, { slotId: other.slots[0]!.id }).expect(400);
  });

  it('30 paralel sorğu vaxtın limitini keçmir və bilet yeri itmir', async () => {
    const day = await signing({ capacities: [4, 4] });
    const results = await Promise.all(Array.from({ length: 30 }, () => order(day, 0)));
    expect(results.filter((item) => item.status === 201)).toHaveLength(4);
    expect(results.filter((item) => item.status !== 201).every((item) => item.body.code === 'SLOT_FULL')).toBe(true);
    expect(await takenOf(day)).toEqual([4, 0]);
    expect((await api.prisma.ticketType.findUniqueOrThrow({ where: { id: day.type } })).taken).toBe(4);
    const numbers = await api.prisma.ticket.findMany({ where: { eventId: day.id }, select: { queueNumber: true } });
    expect(numbers.map((item) => item.queueNumber).sort()).toEqual([1, 2, 3, 4]);
  });

  it('gec vaxta yazılan, əvvəl alsa da, böyük nömrə alır', async () => {
    const day = await signing();
    const late = await bought(day, 1);
    const early = await bought(day, 0, 2);
    expect(late.view.tickets[0]!.number).toBe(4);
    expect(early.view.tickets.map((ticket) => ticket.number).sort()).toEqual([1, 2]);
  });

  it('bron bitəndə vaxtdakı yer açılır', async () => {
    const day = await signing({ capacities: [1], price: 1500 });
    const { token } = (await order(day, 0).expect(201)).body;
    await order(day, 0).expect(409);
    await api.prisma.order.update({ where: { number: (await see(token)).number }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await order(day, 0).expect(201);
    expect(await takenOf(day)).toEqual([1]);
  });

  it('təsdiqlənən sifariş vaxtı yalnız təsdiqdə tutur, dolubsa, alıcı sonra seçir', async () => {
    const day = await signing({ capacities: [1, 1], mode: 'APPROVAL' });
    const orders = [(await order(day, 0).expect(201)).body.token, (await order(day, 0).expect(201)).body.token] as string[];
    expect(await takenOf(day)).toEqual([0, 0]);
    for (const token of orders) {
      const row = await api.prisma.order.findUniqueOrThrow({ where: { number: (await see(token)).number } });
      await manager.post(`/admin/orders/${row.id}/approve`, {}).expect(204);
    }
    expect(await takenOf(day)).toEqual([1, 0]);
    const second = await see(orders[1]!);
    expect(second.signing!.slot).toBeNull();
    expect(second.tickets[0]!.number).toBeNull();
    await api.client().put(`/orders/${orders[1]}/slot`, { slotId: day.slots[1]!.id }).expect(204);
    expect((await see(orders[1]!)).tickets[0]!.number).toBe(2);
    expect(await takenOf(day)).toEqual([1, 1]);
  });

  it('alıcı vaxtını dəyişir: köhnə yer açılır, nömrə yenilənir, dolu vaxta keçmir', async () => {
    const day = await signing({ capacities: [2, 1] });
    const { token } = await bought(day, 0);
    await api.client().put(`/orders/${token}/slot`, { slotId: day.slots[1]!.id }).expect(204);
    expect(await takenOf(day)).toEqual([0, 1]);
    expect((await see(token)).tickets[0]!.number).toBe(3);
    const other = await bought(day, 0);
    expect((await api.client().put(`/orders/${other.token}/slot`, { slotId: day.slots[1]!.id }).expect(409)).body.code).toBe('SLOT_FULL');
    expect(await takenOf(day)).toEqual([1, 1]);
  });

  it('qarşı-qarşıya vaxt dəyişənlər bir-birini kilidləmir', async () => {
    const day = await signing({ capacities: [10, 10] });
    const orders = await Promise.all([0, 1, 0, 1, 0, 1].map((slot) => bought(day, slot).then((item) => ({ ...item, slot }))));
    const results = await Promise.all(orders.map((item) => api.client().put(`/orders/${item.token}/slot`, { slotId: day.slots[1 - item.slot]!.id })));
    expect(results.map((item) => item.status)).toEqual(Array(6).fill(204));
    expect(await takenOf(day)).toEqual([3, 3]);
  });

  it('pulu qaytarılan bilet vaxtı və nömrəni azad edir', async () => {
    const day = await signing({ capacities: [2], price: 1500 });
    const { token, url } = (await order(day, 0).expect(201)).body as { token: string; url: string };
    await api.client().post(`/demo-bank/${url.split('/').at(-1)}`, { scenario: 'success' }).expect(200);
    const view = await see(token);
    expect(view.tickets[0]!.number).toBe(1);
    const row = await api.prisma.ticket.findFirstOrThrow({ where: { eventId: day.id } });
    const boss = await api.signIn('SUPER_ADMIN');
    await boss.post(`/admin/orders/${row.orderId}/refunds`, { ticketIds: [row.id], reason: 'Gələ bilmir' }).expect(204);
    expect(await takenOf(day)).toEqual([0]);
    expect(await mine(row.code)).toBeNull();
    const again = await see((await order(day, 0).expect(201)).body.token);
    expect(again.signing!.slot!.id).toBe(day.slots[0]!.id);
    expect(await api.prisma.ticket.count({ where: { eventId: day.id, queueNumber: 1 } })).toBe(0);
  });
});

describe('admin vaxtları', () => {
  it('yazılan olan vaxt silinmir, sürüşmür və limitdən aşağı düşmür', async () => {
    const day = await signing();
    await bought(day, 0, 2);
    const save = (slots: object[]) => manager.put(`/admin/events/${day.id}/signing`, { arrivedOnly: true, slots });
    const [first, second] = day.slots as [Day['slots'][number], Day['slots'][number]];
    expect((await save([second]).expect(409)).body.code).toBe('IN_USE');
    expect((await save([{ ...first, capacity: 1 }, second]).expect(400)).body.fields['slots.0.capacity']).toContain('2');
    await save([{ ...first, endsAt: new Date(Date.parse(first.endsAt) - 60_000).toISOString() }, second]).expect(400);
    await save([{ ...first, capacity: 5 }, second]).expect(204);
    await manager.send('delete', `/admin/events/${day.id}/signing`).expect(409);
    // Limit artıb: aralıq dolanda nömrə hamısından sonra gəlir, amma heç kimlə üst-üstə düşmür.
    const more = await bought(day, 0, 2);
    expect(more.view.tickets.map((ticket) => ticket.number).sort()).toEqual([3, 7]);
  });

  it('tədbirdən kənar və üst-üstə düşən vaxt qəbul edilmir, başqa rol dəyişə bilmir', async () => {
    const day = await signing();
    const [first] = day.slots as [Day['slots'][number]];
    const outside = { startsAt: new Date(Date.parse(first.startsAt) - HOUR).toISOString(), endsAt: first.startsAt, capacity: 1 };
    await manager.put(`/admin/events/${day.id}/signing`, { arrivedOnly: true, slots: [outside] }).expect(400);
    await manager.put(`/admin/events/${day.id}/signing`, { arrivedOnly: true, slots: [first, { ...first, id: undefined }] }).expect(400);
    await gate.put(`/admin/events/${day.id}/signing`, { arrivedOnly: true, slots: [first] }).expect(403);
  });

  it('tədbir sürüşəndə vaxtlar da sürüşür', async () => {
    const day = await signing();
    await bought(day, 0);
    const { version, event } = (await manager.get(`/admin/events/${day.id}`).expect(200)).body;
    const move = (value: string) => new Date(Date.parse(value) + 24 * HOUR).toISOString();
    await manager.put(`/admin/events/${day.id}`, { version, event: { ...event, startsAt: move(event.startsAt), endsAt: move(event.endsAt) } }).expect(204);
    const after = (await manager.get(`/admin/events/${day.id}/signing`).expect(200)).body;
    expect(after.slots.map((slot: { startsAt: string }) => slot.startsAt)).toEqual(day.slots.map((slot) => move(slot.startsAt)));
  });
});

describe('canlı növbə', () => {
  it('çağırır, bitirir, ötürür, qaytarır; hamı öz yerini görür', async () => {
    const day = await signing();
    const { view } = await bought(day, 0, 3);
    const last = await bought(day, 1);
    const code = last.view.tickets[0]!.code!;
    expect(await mine(code)).toMatchObject({ opened: false, number: 4, ahead: 3, minutes: null, near: false });
    const one = (await next(day, null).expect(200)).body as SigningBoard;
    expect(one.current).toBe(1);
    expect(await mine(code)).toMatchObject({ opened: true, current: 1, ahead: 3, near: true });
    expect((await mine(code)).minutes).toBeGreaterThan(0);

    // İki işçi eyni anda basır: növbə yalnız bir nəfər irəliləyir.
    const both = await Promise.all([next(day, one.person!.ticketId), next(day, one.person!.ticketId)]);
    expect(both.map((item) => item.status).sort()).toEqual([200, 409]);
    const two = await board(day);
    expect(two.current).toBe(2);
    expect(two.done).toBe(1);

    const three = (await next(day, two.person!.ticketId, true).expect(200)).body as SigningBoard;
    expect(three.current).toBe(3);
    expect(three.skipped.map((item) => item.number)).toEqual([2]);
    const back = (await gate.post(`/admin/signing/${day.id}/tickets/${three.skipped[0]!.ticketId}/back`).expect(200)).body as SigningBoard;
    expect(back.next.map((item) => item.number)).toEqual([2, 4]);
    expect(view.tickets).toHaveLength(3);

    await gate.post(`/admin/signing/${day.id}/pause`, { paused: true }).expect(200);
    expect((await next(day, back.person!.ticketId).expect(409)).body.code).toBe('PAUSED');
    expect(await mine(code)).toMatchObject({ paused: true, minutes: null });
    await gate.post(`/admin/signing/${day.id}/pause`, { paused: false }).expect(200);

    let now = back;
    for (const expected of [2, 4, null]) {
      now = (await next(day, now.person?.ticketId ?? null).expect(200)).body as SigningBoard;
      expect(now.current).toBe(expected);
    }
    expect((await next(day, null).expect(409)).body.code).toBe('QUEUE_EMPTY');
    expect((await mine(code)).state).toBe('DONE');
  });

  it('böyük ekranda və açıq cavabda ad yoxdur', async () => {
    const day = await signing();
    await bought(day, 0, 2);
    await next(day, null).expect(200);
    const { body } = await api.client().get(`/events/${day.slug}/signing`).expect(200);
    expect((body as SigningScreen).current).toBe(1);
    expect((body as SigningScreen).next).toEqual([2]);
    expect(JSON.stringify(body)).not.toContain('Aynur');
    await api.client().get(`/admin/signing/${day.id}`).expect(401);
    await (await api.signIn('STUDENT')).get(`/admin/signing/${day.id}`).expect(403);
  });

  it('yalnız girişdən keçən çağırılır', async () => {
    const day = await signing({ arrivedOnly: true });
    const { view } = await bought(day, 0, 2);
    expect((await next(day, null).expect(409)).body.code).toBe('QUEUE_EMPTY');
    const second = view.tickets.find((ticket) => ticket.number === 2)!;
    expect((await mine(second.code!)).needsArrival).toBe(true);
    await api.prisma.ticket.update({ where: { code: second.code! }, data: { checkedInAt: new Date() } });
    const now = (await next(day, null).expect(200)).body as SigningBoard;
    expect(now.current).toBe(2);
    expect(now.absent).toBe(1);
  });

  it('kitabın adı yazılır, işçi görür, çağırılandan sonra dəyişmir; kitab verilir', async () => {
    const day = await signing();
    const { view } = await bought(day, 0);
    const code = view.tickets[0]!.code!;
    await api.client().put(`/tickets/${code}/dedication`, { text: 'x'.repeat(61) }).expect(400);
    await api.client().put(`/tickets/${code}/dedication`, { text: 'Nənəm Səkinəyə' }).expect(204);
    const now = (await next(day, null).expect(200)).body as SigningBoard;
    expect(now.person).toMatchObject({ dedication: 'Nənəm Səkinəyə', book: 'waiting' });
    expect((await api.client().put(`/tickets/${code}/dedication`, { text: 'Başqa' }).expect(409)).body.code).toBe('ALREADY_CALLED');
    const given = (await gate.post(`/admin/signing/${day.id}/tickets/${now.person!.ticketId}/book`, { given: true }).expect(200)).body as SigningBoard;
    expect(given.person!.book).toBe('given');
    await api.client().put('/tickets/uydurma/dedication', { text: 'a' }).expect(404);
  });

  it('növbə yaxınlaşanda hər ünvana bir məktub gedir', async () => {
    const day = await signing();
    const email = `yaxin-${randomUUID().slice(0, 8)}@sehne.test`;
    await bought(day, 0);
    await bought(day, 0, 2, { email });
    await next(day, null).expect(200);
    await tick();
    const near = () => api.letters.filter((item) => item.to === email && item.subject.startsWith('Növbən yaxınlaşır'));
    expect(near()).toHaveLength(1);
    expect(near()[0]!.text).toContain('/bilet/');
    await next(day, (await board(day)).person!.ticketId).expect(200);
    await tick();
    expect(near()).toHaveLength(1);
    expect(api.letters.find((item) => item.to === email && item.attachments.length)!.text).toContain('İmza vaxtın:');
  });

  it('dəyişiklik canlı gəlir, yalnız öz tədbirinin otağına', async () => {
    const [day, other] = [await signing(), await signing()];
    await bought(day, 0);
    await api.app.listen(0);
    const { port } = api.app.getHttpServer().address() as AddressInfo;
    const connect = async (slug: string) => {
      const socket = io(`http://127.0.0.1:${port}`, { path: LIVE_PATH, transports: ['websocket'], forceNew: true });
      let count = 0;
      socket.on(LIVE_CHANGED, () => count++);
      await new Promise<void>((done, reject) => socket.on('connect', done).on('connect_error', reject));
      socket.emit(LIVE_JOIN, slug);
      return { socket, count: () => count };
    };
    const [here, there] = await Promise.all([connect(day.slug), connect(other.slug)]);
    await new Promise((done) => setTimeout(done, 100));
    await next(day, null).expect(200);
    await expect.poll(here.count).toBe(1);
    expect(there.count()).toBe(0);
    here.socket.close();
    there.socket.close();
    const foreign = io(`http://127.0.0.1:${port}`, { path: LIVE_PATH, transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { origin: 'https://basqa.example' } });
    await new Promise<void>((done, reject) => foreign.on('connect_error', () => done()).on('connect', () => reject(new Error('qoşuldu'))));
    foreign.close();
  });
});
