import { randomUUID } from 'node:crypto';
import { type CreateOrder, EMPTY_TEXT, type Localized, type OrderView, type SalesInput, type Scan } from '@sehne/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DemoCardProvider, PAYMENT_PROVIDER } from '../src/tickets/payment-provider.js';
import { JobsService } from '../src/tickets/jobs.service.js';
import { startApp } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
let manager: Awaited<ReturnType<typeof api.signIn>>;
let gate: Awaited<ReturnType<typeof api.signIn>>;
let typeId: string;
beforeAll(async () => {
  api = await startApp();
  [manager, gate] = await Promise.all([api.signIn('EVENT_MANAGER'), api.signIn('CHECKIN_STAFF')]);
  typeId = (await api.prisma.eventType.findUniqueOrThrow({ where: { slug: 'seminar' } })).id;
});
afterAll(() => api.app.close());

const t = (az: string, ru = '', en = ''): Localized => ({ az, ru, en });
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const tick = () => api.app.get(JobsService).tick();
type TypeInput = SalesInput['types'][number];
const ticketType = (changes: Partial<TypeInput> = {}): TypeInput => ({ name: t('Adi', 'Обычный', 'Standard'), description: EMPTY_TEXT, price: 1500, quantity: 10, minPerOrder: 1, maxPerOrder: 5, salesFrom: null, salesTo: null, active: true, withBook: false, ...changes });

/** Dərc olunmuş, satışı qurulmuş tədbir. */
async function sale(types: Partial<TypeInput>[] = [{}], rules: Partial<SalesInput> = {}, startsIn = 72) {
  const { id } = (await manager.post('/admin/events', { title: t(`Bilet sınağı ${randomUUID().slice(0, 8)}`), typeId }).expect(201)).body as { id: string };
  const base = (await manager.get(`/admin/events/${id}`).expect(200)).body.event;
  await manager.put(`/admin/events/${id}`, { version: 0, event: { ...base, summary: t('Qısa'), description: t('Uzun'), format: 'ONLINE', startsAt: inHours(startsIn), endsAt: inHours(startsIn + 2) } }).expect(204);
  await manager.post(`/admin/events/${id}/publish`, {}).expect(204);
  await manager.put(`/admin/events/${id}/sales`, { mode: 'OPEN', waitlist: true, refundHours: 24, questions: [], ...rules, types: types.map(ticketType) }).expect(204);
  const sales = (await manager.get(`/admin/events/${id}/sales`).expect(200)).body;
  return { id, slug: base.slug as string, sales, types: sales.types.map((item: { id: string }) => item.id) as string[] };
}
type Sale = Awaited<ReturnType<typeof sale>>;
const buyer = (email = `alici-${randomUUID().slice(0, 8)}@sehne.test`) => ({ name: 'Aynur Alıcı', email });
const order = (event: Sale, quantity = 1, extra: Partial<CreateOrder> = {}) => api.client().post(`/events/${event.slug}/orders`, { items: [{ typeId: event.types[0]!, quantity }], ...buyer(), ...extra });
const refOf = (url: string) => url.split('/').at(-1)!;
const pay = (url: string, scenario = 'success') => api.client().post(`/demo-bank/${refOf(url)}`, { scenario });
const see = async (token: string) => (await api.client().get(`/orders/${token}`).expect(200)).body as OrderView;
async function bought(event: Sale, quantity = 1, extra: Partial<CreateOrder> = {}) {
  const { token, url } = (await order(event, quantity, extra).expect(201)).body;
  if (url) await pay(url).expect(200);
  return { token: token as string, view: await see(token) };
}
const taken = async (event: Sale) => (await api.prisma.ticketType.findUniqueOrThrow({ where: { id: event.types[0]! } })).taken;
const expireNow = (token: string, view: OrderView) => api.prisma.order.update({ where: { number: view.number }, data: { expiresAt: new Date(Date.now() - 1000) } }).then(() => token);
const scan = async (event: Sale, code: string, clientId: string = randomUUID(), scannedAt: string | null = null) => (await gate.post(`/admin/checkin/${event.id}/scan`, { code, clientId, scannedAt }).expect(200)).body as Scan;
const lettersTo = async (email: string) => {
  await tick();
  return api.letters.filter((item) => item.to === email);
};

describe('yer sayı', () => {
  it('son bilet üçün 50 paralel sorğudan yalnız biri uğurlu olur', async () => {
    const event = await sale([{ quantity: 1 }]);
    const results = await Promise.all(Array.from({ length: 50 }, () => order(event)));
    const codes = results.map((item) => item.status);
    expect(codes.filter((code) => code === 201)).toHaveLength(1);
    expect(codes.filter((code) => code === 409)).toHaveLength(49);
    expect(results.filter((item) => item.status === 409).every((item) => item.body.code === 'SOLD_OUT')).toBe(true);
    expect(await taken(event)).toBe(1);
    expect(await api.prisma.order.count({ where: { eventId: event.id } })).toBe(1);
  });

  it('hər kəs 2 bilet istəyəndə say heç vaxt keçilmir', async () => {
    const event = await sale([{ quantity: 7, price: 0 }]);
    const results = await Promise.all(Array.from({ length: 20 }, () => order(event, 2)));
    expect(results.filter((item) => item.status === 201)).toHaveLength(3);
    expect(await api.prisma.ticket.count({ where: { eventId: event.id } })).toBe(6);
  });

  it('iki növü tərs sıra ilə alan sifarişlər bir-birini kilidləmir', async () => {
    const event = await sale([{ quantity: 100 }, { quantity: 100 }]);
    const [a, b] = event.types as [string, string];
    const results = await Promise.all(Array.from({ length: 20 }, (_, index) => order(event, 1, { items: (index % 2 ? [a, b] : [b, a]).map((id) => ({ typeId: id, quantity: 1 })) })));
    expect(results.map((item) => item.status)).toEqual(Array(20).fill(201));
  });

  it('baza özü də artıq satışı buraxmır', async () => {
    const event = await sale([{ quantity: 1 }]);
    await expect(api.prisma.ticketType.update({ where: { id: event.types[0]! }, data: { taken: 2 } })).rejects.toThrow(/taken_check/);
  });

  it('10 dəqiqə ödənilməyən yer açılır, vaxtı bitən bron başqasına mane olmur', async () => {
    const event = await sale([{ quantity: 1 }]);
    const { token } = (await order(event).expect(201)).body;
    const view = await see(token);
    const minutes = (new Date(view.expiresAt!).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9.5);
    expect(minutes).toBeLessThanOrEqual(10);
    await order(event).expect(409);
    await expireNow(token, view);
    await order(event).expect(201);
    expect((await see(token)).status).toBe('EXPIRED');
    expect(await taken(event)).toBe(1);
  });

  it('alıcı vaz keçəndə yer dərhal açılır', async () => {
    const event = await sale([{ quantity: 1 }]);
    const { token } = (await order(event).expect(201)).body;
    await api.client().post(`/orders/${token}/cancel`).expect(204);
    await api.client().post(`/orders/${token}/cancel`).expect(409);
    expect(await taken(event)).toBe(0);
  });
});

describe('ödəniş', () => {
  it('uğurlu kart bileti yaradır, məktub PDF ilə gedir', async () => {
    const event = await sale([{ price: 1500 }]);
    const { email } = buyer();
    const { view } = await bought(event, 2, { email });
    expect(view).toMatchObject({ status: 'PAID', total: 3000, isDemo: true, payment: { status: 'SUCCEEDED', card: '4242' } });
    expect(view.tickets).toHaveLength(2);
    const [letter] = await lettersTo(email);
    expect(letter!.subject).toContain('Biletin hazırdır');
    expect(letter!.text).toContain('Sınaq rejimi');
    expect(letter!.attachments[0]!.content.subarray(0, 5).toString()).toBe('%PDF-');
    await tick();
    expect(api.letters.filter((item) => item.to === email)).toHaveLength(1);
  });

  it('rədd edilən kartdan sonra eyni sifarişi başqa kartla ödəmək olur', async () => {
    const event = await sale();
    const { token, url } = (await order(event).expect(201)).body;
    expect((await pay(url, 'declined').expect(200)).body).toEqual({ status: 'FAILED', failure: 'declined' });
    expect((await see(token)).status).toBe('PENDING');
    const again = (await api.client().post(`/orders/${token}/pay`).expect(200)).body.url;
    expect(again).not.toBe(url);
    expect((await pay(again, 'insufficient').expect(200)).body.failure).toBe('insufficient');
    const third = (await api.client().post(`/orders/${token}/pay`).expect(200)).body.url;
    await pay(third).expect(200);
    expect((await see(token)).tickets).toHaveLength(1);
  });

  it('eyni bank cavabı paralel gələndə ikinci bilet yaranmır', async () => {
    const event = await sale();
    const { token, url } = (await order(event, 2).expect(201)).body;
    const bank = api.app.get<DemoCardProvider>(PAYMENT_PROVIDER);
    const { raw, signature } = bank.respond(refOf(url), 3000, 'success');
    const send = () => api.client().send('post', '/payments/callback').set('Content-Type', 'application/json').set('X-Payment-Signature', signature).send(raw.toString());
    const results = await Promise.all([send(), send(), send(), send()]);
    expect(results.map((item) => item.status)).toEqual([204, 204, 204, 204]);
    expect((await see(token)).tickets).toHaveLength(2);
  });

  it('imzasız və ya dəyişdirilmiş cavab bilet vermir', async () => {
    const event = await sale();
    const { token, url } = (await order(event).expect(201)).body;
    const bank = api.app.get<DemoCardProvider>(PAYMENT_PROVIDER);
    const send = (body: string, signature: string) => api.client().send('post', '/payments/callback').set('Content-Type', 'application/json').set('X-Payment-Signature', signature).send(body);
    const good = bank.respond(refOf(url), 1500, 'success');
    const bad = bank.respond(refOf(url), 1500, 'declined');
    await send(good.raw.toString(), '').expect(401);
    await send(good.raw.toString(), bad.signature).expect(401);
    const cheap = bank.respond(refOf(url), 1, 'success');
    await send(cheap.raw.toString(), cheap.signature).expect(400);
    expect(await see(token)).toMatchObject({ status: 'PENDING', tickets: [] });
  });

  it('gec gələn ödəniş: yer varsa bilet yaranır, yoxdursa pul qayıdır', async () => {
    const event = await sale([{ quantity: 1 }]);
    const bank = api.app.get<DemoCardProvider>(PAYMENT_PROVIDER);
    const late = async (url: string) => {
      const { raw, signature } = bank.respond(refOf(url), 1500, 'success');
      await api.client().send('post', '/payments/callback').set('Content-Type', 'application/json').set('X-Payment-Signature', signature).send(raw.toString()).expect(204);
    };
    const [first, second] = [{ email: buyer().email }, { email: buyer().email }];
    const a = (await order(event, 1, first).expect(201)).body;
    await expireNow(a.token, await see(a.token));
    const b = (await order(event, 1, second).expect(201)).body;
    await expireNow(b.token, await see(b.token));
    await tick();
    await late(a.url);
    expect((await see(a.token)).status).toBe('PAID');
    await late(b.url);
    expect(await see(b.token)).toMatchObject({ status: 'EXPIRED', tickets: [] });
    expect(await api.prisma.refund.findMany({ where: { order: { buyerEmail: second.email } } })).toMatchObject([{ status: 'SUCCEEDED', amount: 1500, isDemo: true }]);
    expect(await taken(event)).toBe(1);
  });

  it('vaxtı bitən sifarişi demo bank qəbul etmir', async () => {
    const event = await sale();
    const { token, url } = (await order(event).expect(201)).body;
    await expireNow(token, await see(token));
    await pay(url).expect(409);
  });

  it('pulsuz bilet kart istəmir', async () => {
    const event = await sale([{ price: 0 }]);
    const { body } = await order(event).expect(201);
    expect(body.url).toBeNull();
    expect(await see(body.token)).toMatchObject({ status: 'PAID', total: 0, isDemo: false });
  });

  it('başqasının sifarişi təxmin edilə bilməz', async () => {
    const event = await sale();
    const { token } = await bought(event);
    await api.client().get(`/orders/${token.slice(0, -2)}xx`).expect(404);
    await api.client().get(`/orders/${randomUUID()}`).expect(404);
    await api.client().get('/tickets/yoxdur.yoxdur').expect(404);
  });
});

describe('qaydalar', () => {
  it('satış vaxtı, say həddi və söndürülmüş növ yoxlanır', async () => {
    const event = await sale([{ salesFrom: inHours(1) }, { salesTo: inHours(-1) }, { active: false }, { minPerOrder: 2, maxPerOrder: 3 }]);
    const buy = (index: number, quantity: number) => order(event, 1, { items: [{ typeId: event.types[index]!, quantity }] });
    for (const index of [0, 1, 2]) expect((await buy(index, 1).expect(409)).body.code).toBe('NOT_ON_SALE');
    await buy(3, 1).expect(400);
    await buy(3, 4).expect(400);
    await buy(3, 2).expect(201);
    const offer = (await api.client().get(`/events/${event.slug}/tickets?lang=ru`).expect(200)).body;
    expect(offer.types.map((item: { state: string; name: string }) => [item.name, item.state])).toEqual([['Обычный', 'soon'], ['Обычный', 'ended'], ['Обычный', 'on']]);
  });

  it('başqa tədbirin bileti bu tədbirdən alınmır, qaralama satılmır', async () => {
    const [a, b] = await Promise.all([sale(), sale()]);
    await order(a, 1, { items: [{ typeId: b.types[0]!, quantity: 1 }] }).expect(409);
    await manager.post(`/admin/events/${a.id}/unpublish`).expect(204);
    await order(a).expect(404);
  });

  it('əlavə suallar yoxlanır və sifarişdə saxlanır', async () => {
    const questions: SalesInput['questions'] = [
      { id: 'olcu', label: t('Köynək ölçüsü'), kind: 'CHOICE', options: [t('S'), t('M')], required: true },
      { id: 'qeyd', label: t('Qeyd'), kind: 'TEXT', options: [], required: false },
    ];
    const event = await sale([{ price: 0 }], { questions });
    expect((await order(event).expect(400)).body.fields).toHaveProperty(['answers.olcu']);
    await order(event, 1, { answers: { olcu: '7' } }).expect(400);
    const { view } = await bought(event, 1, { answers: { olcu: '1' } });
    const [row] = (await manager.get(`/admin/orders?q=${view.number}`).expect(200)).body.items;
    expect((await manager.get(`/admin/orders/${row.id}`).expect(200)).body.answers).toEqual([{ label: 'Köynək ölçüsü', answer: 'M' }]);
  });

  it('dəvətli tədbirin biletləri kodsuz görünmür və alınmır', async () => {
    const event = await sale([{}], { mode: 'INVITE' });
    const code = new URL(event.sales.inviteUrl).searchParams.get('devet')!;
    expect((await api.client().get(`/events/${event.slug}/tickets`).expect(200)).body).toMatchObject({ invited: false, types: [] });
    await order(event).expect(403);
    await order(event, 1, { invite: code }).expect(201);
    await manager.post(`/admin/events/${event.id}/invite`).expect(204);
    await order(event, 1, { invite: code }).expect(403);
  });

  it('təsdiqlə qeydiyyat: yer yalnız qəbul ediləndə tutulur', async () => {
    const event = await sale([{ quantity: 1 }], { mode: 'APPROVAL' });
    const [first, second] = [buyer(), buyer()];
    const a = (await order(event, 1, first).expect(201)).body;
    const b = (await order(event, 1, second).expect(201)).body;
    expect([a.url, await taken(event), (await see(a.token)).status]).toEqual([null, 0, 'REVIEW']);
    const id = async (email: string) => (await manager.get(`/admin/orders?q=${email}`).expect(200)).body.items[0].id as string;
    const [firstId, secondId] = [await id(first.email), await id(second.email)];
    await manager.post(`/admin/orders/${firstId}/approve`).expect(204);
    await manager.post(`/admin/orders/${firstId}/approve`).expect(409);
    expect((await manager.post(`/admin/orders/${secondId}/approve`).expect(409)).body.code).toBe('SOLD_OUT');
    await manager.post(`/admin/orders/${secondId}/reject`, { reason: 'Yer yoxdur' }).expect(204);
    await pay((await api.client().post(`/orders/${a.token}/pay`).expect(200)).body.url).expect(200);
    expect((await see(a.token)).tickets).toHaveLength(1);
    expect((await see(b.token)).status).toBe('REJECTED');
    expect((await lettersTo(second.email)).map((item) => item.subject).join()).toContain('qəbul olunmadı');
  });

  it('satılandan az say və satılmış növün silinməsi qəbul olunmur', async () => {
    const event = await sale();
    await bought(event, 3);
    const { mode, waitlist, refundHours, questions, types } = event.sales as SalesInput;
    const save = (list: TypeInput[]) => manager.put(`/admin/events/${event.id}/sales`, { mode, waitlist, refundHours, questions, types: list });
    expect((await save([{ ...types[0]!, quantity: 2 }]).expect(400)).body.fields).toHaveProperty(['types.0.quantity']);
    await save([]).expect(409);
    await save([{ ...types[0]!, quantity: 3 }]).expect(204);
  });
});

describe('promo kod', () => {
  const promo = async (changes: object = {}) => {
    const code = `T${randomUUID().slice(0, 7).toUpperCase()}`;
    const input = { code, eventId: null, kind: 'PERCENT', value: 20, maxUses: null, endsAt: null, active: true, ...changes };
    return { ...input, id: (await manager.post('/admin/promos', input).expect(201)).body.id as string };
  };

  it('faiz və məbləğ düzgün çıxılır, 100% endirim kart istəmir', async () => {
    const event = await sale([{ price: 1999 }]);
    const [percent, amount, free] = await Promise.all([promo({ value: 15 }), promo({ kind: 'AMOUNT', value: 500 }), promo({ value: 100 })]);
    const check = async (code: string) => (await api.client().post(`/events/${event.slug}/promo`, { items: [{ typeId: event.types[0], quantity: 1 }], promo: code.toLowerCase() }).expect(200)).body;
    expect(await check(percent.code)).toEqual({ subtotal: 1999, discount: 299, total: 1700 });
    expect(await check(amount.code)).toEqual({ subtotal: 1999, discount: 500, total: 1499 });
    const { body } = await order(event, 1, { promo: free.code }).expect(201);
    expect(body.url).toBeNull();
    expect((await see(body.token)).status).toBe('PAID');
  });

  it('limit paralel sifarişlərdə keçilmir, ödənilməyən sifariş kodu geri verir', async () => {
    const event = await sale([{ quantity: 50 }]);
    const { id, code } = await promo({ maxUses: 2 });
    const results = await Promise.all(Array.from({ length: 10 }, () => order(event, 1, { promo: code })));
    const good = results.filter((item) => item.status === 201);
    expect(good).toHaveLength(2);
    expect(await taken(event)).toBe(2);
    const token = good[0]!.body.token;
    await expireNow(token, await see(token));
    await tick();
    expect((await api.prisma.promoCode.findUniqueOrThrow({ where: { id } })).used).toBe(1);
  });

  it('vaxtı bitmiş, söndürülmüş və başqa tədbirin kodu işləmir', async () => {
    const [event, other] = await Promise.all([sale(), sale()]);
    for (const changes of [{ endsAt: inHours(-1) }, { active: false }, { eventId: other.id }]) {
      const { code } = await promo(changes);
      expect((await order(event, 1, { promo: code }).expect(400)).body.code).toBe('BAD_PROMO');
    }
    expect(await taken(event)).toBe(0);
  });
});

describe('gözləmə siyahısı', () => {
  const join = (event: Sale, email: string, quantity = 1) => api.client().post(`/events/${event.slug}/waitlist`, { typeId: event.types[0], quantity, name: 'Növbə Gözləyən', email });

  it('boşalan yer sıradakı birinciyə təklif olunur, kənardan alan önə keçmir', async () => {
    const event = await sale([{ quantity: 1 }]);
    const [first, second] = [buyer().email, buyer().email];
    await join(event, first).expect(409);
    const { token } = (await order(event).expect(201)).body;
    await join(event, first).expect(204);
    await join(event, first).expect(204);
    await join(event, second).expect(204);
    expect(await api.prisma.waitlistEntry.count({ where: { eventId: event.id } })).toBe(2);

    await api.client().post(`/orders/${token}/cancel`).expect(204);
    await order(event).expect(409);
    const letters = await lettersTo(first);
    expect(letters[0]!.subject).toContain('Yer açıldı');
    expect(await lettersTo(second)).toHaveLength(0);

    const offered = letters[0]!.text.match(/sifaris\/(\S+)/)![1]!;
    await pay((await api.client().post(`/orders/${offered}/pay`).expect(200)).body.url).expect(200);
    expect((await see(offered)).tickets).toHaveLength(1);
  });

  it('təklif vaxtında götürülməsə növbətiyə keçir, say artanda da təklif gedir', async () => {
    const event = await sale([{ quantity: 1 }]);
    await bought(event);
    const people = [buyer().email, buyer().email, buyer().email];
    for (const email of people) await join(event, email).expect(204);
    const { mode, waitlist, refundHours, questions, types } = event.sales as SalesInput;
    await manager.put(`/admin/events/${event.id}/sales`, { mode, waitlist, refundHours, questions, types: [{ ...types[0]!, quantity: 2 }] }).expect(204);
    expect(await lettersTo(people[0]!)).toHaveLength(1);
    await api.prisma.order.updateMany({ where: { buyerEmail: people[0] }, data: { expiresAt: new Date(Date.now() - 1) } });
    await tick();
    expect(await lettersTo(people[1]!)).toHaveLength(1);
    expect(await lettersTo(people[2]!)).toHaveLength(0);
    expect(await taken(event)).toBe(2);
  });
});

describe('qaytarma və ötürmə', () => {
  const row = async (view: OrderView) => (await manager.get(`/admin/orders?q=${view.number}`).expect(200)).body.items[0] as { id: string; refundRequested: boolean };
  const detail = async (view: OrderView) => (await manager.get(`/admin/orders/${(await row(view)).id}`).expect(200)).body;

  it('sorğu adminə düşür, təsdiqdən sonra pul qayıdır və QR işləmir', async () => {
    const event = await sale();
    const { token, view } = await bought(event, 2);
    const [first, second] = view.tickets;
    const request = () => api.client().post(`/orders/${token}/refunds`, { ticketIds: [first!.id], reason: 'Gələ bilmirəm' });
    expect((await request().expect(200)).body).toEqual({ status: 'requested' });
    await request().expect(409);
    expect((await row(view)).refundRequested).toBe(true);
    const [refund] = (await detail(view)).refunds;
    expect(refund).toMatchObject({ amount: 1500, status: 'REQUESTED' });
    await gate.post(`/admin/refunds/${refund.id}/accept`).expect(403);
    await manager.post(`/admin/refunds/${refund.id}/accept`).expect(204);
    await manager.post(`/admin/refunds/${refund.id}/accept`).expect(409);
    expect(await taken(event)).toBe(1);
    expect((await scan(event, first!.code!)).result).toBe('cancelled');
    expect((await scan(event, second!.code!)).result).toBe('ok');
    expect((await see(token)).status).toBe('PAID');
  });

  it('rədd edilən sorğudan sonra bilet işləyir', async () => {
    const event = await sale();
    const { token, view } = await bought(event);
    await api.client().post(`/orders/${token}/refunds`, { ticketIds: [view.tickets[0]!.id] }).expect(200);
    await manager.post(`/admin/refunds/${(await detail(view)).refunds[0].id}/reject`, { reason: 'Vaxt azdır' }).expect(204);
    expect((await scan(event, view.tickets[0]!.code!)).result).toBe('ok');
  });

  it('endirimli sifarişin hissələri cəmdə ödənilən məbləğə bərabərdir', async () => {
    const event = await sale([{ price: 1000 }]);
    const code = `K${randomUUID().slice(0, 7).toUpperCase()}`;
    await manager.post('/admin/promos', { code, eventId: event.id, kind: 'AMOUNT', value: 1, maxUses: null, endsAt: null, active: true }).expect(201);
    const { view } = await bought(event, 3, { promo: code });
    expect(view.total).toBe(2999);
    expect(view.tickets.reduce((sum, item) => sum + item.price, 0)).toBe(2999);
    const { id } = await row(view);
    await Promise.all(view.tickets.map((item) => manager.post(`/admin/orders/${id}/refunds`, { ticketIds: [item.id] }).expect(204)));
    expect((await detail(view)).status).toBe('REFUNDED');
    const sum = await api.prisma.refund.aggregate({ where: { orderId: id, status: 'SUCCEEDED' }, _sum: { amount: true } });
    expect(sum._sum.amount).toBe(2999);
    const money = (await manager.get(`/admin/orders?q=${view.number}`).expect(200)).body.money;
    expect(money).toEqual({ real: { paid: 0, refunded: 0 }, demo: { paid: 2999, refunded: 2999 } });
  });

  it('son tarixdən sonra alıcı qaytara bilmir, pulsuz bileti dərhal ləğv edir', async () => {
    const [paid, free] = await Promise.all([sale([{}], { refundHours: 100 }), sale([{ price: 0 }])]);
    const a = await bought(paid);
    expect(a.view.canRefund).toBe(false);
    expect((await api.client().post(`/orders/${a.token}/refunds`, { ticketIds: [a.view.tickets[0]!.id] }).expect(409)).body.code).toBe('REFUND_TOO_LATE');
    const b = await bought(free);
    expect((await api.client().post(`/orders/${b.token}/refunds`, { ticketIds: [b.view.tickets[0]!.id] }).expect(200)).body).toEqual({ status: 'cancelled' });
    expect(await taken(free)).toBe(0);
  });

  it('başqa sifarişin biletini qaytarmaq və ötürmək olmur', async () => {
    const event = await sale();
    const [mine, other] = [await bought(event), await bought(event)];
    const ticketId = other.view.tickets[0]!.id;
    await api.client().post(`/orders/${mine.token}/refunds`, { ticketIds: [ticketId] }).expect(409);
    await api.client().post(`/orders/${mine.token}/transfer`, { ticketId, name: 'Oğru', email: 'ogru@sehne.test' }).expect(409);
  });

  it('ötürülən biletin köhnə kodu işləmir, yenisi yalnız yeni sahibinə gedir', async () => {
    const event = await sale();
    const { token, view } = await bought(event);
    const ticket = view.tickets[0]!;
    const { email } = buyer();
    await api.client().post(`/orders/${token}/transfer`, { ticketId: ticket.id, name: 'Yeni Sahib', email }).expect(204);
    expect((await see(token)).tickets[0]).toMatchObject({ code: null, transferred: true, holder: 'Yeni Sahib' });
    await api.client().get(`/tickets/${ticket.code}`).expect(404);
    expect((await scan(event, ticket.code!)).result).toBe('invalid');
    const fresh = (await lettersTo(email))[0]!.text.match(/bilet\/(\S+)/)![1]!;
    expect((await api.client().get(`/tickets/${fresh}`).expect(200)).body.holder).toBe('Yeni Sahib');
    expect((await scan(event, fresh)).result).toBe('ok');
    await api.client().post(`/orders/${token}/refunds`, { ticketIds: [ticket.id] }).expect(409);
  });

  it('tədbir ləğv olunanda alıcı xəbər alır, son tarixdən asılı olmadan pulunu istəyir', async () => {
    const event = await sale([{}], { refundHours: null });
    const { email } = buyer();
    const { token, view } = await bought(event, 1, { email });
    const pending = (await order(event).expect(201)).body;
    expect((await manager.send('delete', `/admin/events/${event.id}`).expect(409)).body.code).toBe('HAS_ORDERS');
    await manager.post(`/admin/events/${event.id}/cancel`, { reason: t('Qonaq xəstələndi') }).expect(204);
    expect((await see(pending.token)).status).toBe('CANCELLED');
    expect((await lettersTo(email)).at(-1)!.text).toContain('Qonaq xəstələndi');
    await api.client().post(`/orders/${token}/refunds`, { ticketIds: [view.tickets[0]!.id] }).expect(200);
  });
});

describe('giriş yoxlanışı', () => {
  it('yaşıl, sarı, qırmızı: eyni bilet iki telefonda eyni anda yalnız bir dəfə keçir', async () => {
    const [event, other] = await Promise.all([sale(), sale()]);
    const { view } = await bought(event);
    const code = view.tickets[0]!.code!;
    expect(await scan(other, code)).toMatchObject({ result: 'wrong_event' });
    const results = await Promise.all(Array.from({ length: 8 }, () => scan(event, code)));
    expect(results.filter((item) => item.result === 'ok')).toHaveLength(1);
    expect(results.filter((item) => item.result === 'used')).toHaveLength(7);
    expect(results.every((item) => item.at && item.holder === 'Aynur Alıcı')).toBe(true);
    expect((await scan(event, 'https://saxta.az/bilet')).result).toBe('invalid');
    expect((await gate.get(`/admin/checkin/${event.id}`).expect(200)).body).toMatchObject({ arrived: 1, total: 1 });
  });

  it('internet kəsiləndən sonra təkrar göndərilən oxutma eyni cavabı alır', async () => {
    const event = await sale();
    const { view } = await bought(event);
    const clientId = randomUUID();
    const at = new Date(Date.now() - 20 * 60_000).toISOString();
    const first = await scan(event, view.tickets[0]!.code!, clientId, at);
    expect(first).toMatchObject({ result: 'ok', at });
    expect(await scan(event, view.tickets[0]!.code!, clientId, at)).toEqual(first);
    expect((await scan(event, view.tickets[0]!.code!)).result).toBe('used');
  });

  it('ada görə tapıb əl ilə keçirmək və səhvi geri almaq olur', async () => {
    const event = await sale();
    const { view } = await bought(event, 1, { name: 'Şəhla Əlizadə' });
    const [found] = (await gate.get(`/admin/checkin/${event.id}/search?q=sehla`).expect(200)).body;
    expect(found).toMatchObject({ holder: 'Şəhla Əlizadə', checkedInAt: null });
    const manual = () => gate.post(`/admin/checkin/${event.id}/tickets/${found.id}`, { clientId: randomUUID() }).expect(200);
    expect((await manual()).body.result).toBe('ok');
    expect((await manual()).body.result).toBe('used');
    await gate.send('delete', `/admin/checkin/${event.id}/tickets/${found.id}`).expect(204);
    expect((await scan(event, view.tickets[0]!.code!)).result).toBe('ok');
  });

  it('giriş işçisi sifarişləri və satışı görmür', async () => {
    const event = await sale();
    await gate.get('/admin/orders').expect(403);
    await gate.get(`/admin/events/${event.id}/sales`).expect(403);
  });
});

describe('kabinet', () => {
  it('hesabsız alınan bilet yalnız təsdiqlənmiş eyni e-poçtda görünür', async () => {
    const event = await sale();
    const user = await api.signIn('STUDENT');
    const stranger = await api.signIn('STUDENT');
    const { view } = await bought(event, 1, { email: user.user.email.toUpperCase() });
    expect((await user.get('/me/tickets').expect(200)).body).toEqual({ orders: [], tickets: [] });
    await api.prisma.user.update({ where: { id: user.user.id }, data: { emailVerifiedAt: new Date() } });
    await api.prisma.user.update({ where: { id: stranger.user.id }, data: { emailVerifiedAt: new Date() } });
    const { body } = await user.get('/me/tickets').expect(200);
    expect(body.orders).toMatchObject([{ number: view.number }]);
    expect(body.tickets).toMatchObject([{ code: view.tickets[0]!.code }]);
    expect((await stranger.get('/me/tickets').expect(200)).body.orders).toEqual([]);
  });
});

describe('açıq səhifə', () => {
  it('qiymət və qalan yer tədbirin kartında görünür, PDF hər üç dildə açılır', async () => {
    const event = await sale([{ price: 2000, quantity: 4 }, { price: 900, quantity: 6 }]);
    expect((await api.client().get(`/events/${event.slug}`).expect(200)).body.sale).toEqual({ state: 'on', from: 900, left: 10 });
    const { view } = await bought(event);
    for (const lang of ['az', 'ru', 'en']) {
      const file = await api.client().get(`/tickets/${view.tickets[0]!.code}/pdf?lang=${lang}`).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
    }
  });
});
