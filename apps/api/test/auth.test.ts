import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cookieOf, PASSWORD, startApp, totpCode } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  api = await startApp();
});
afterAll(() => api.app.close());
const NEW = 'tamam-yeni-sifre-2026';

describe('giriş', () => {
  it('səhv şifrə və olmayan e-poçt eyni cavabı alır', async () => {
    const user = await api.createUser('STUDENT');
    const wrong = await api.client().login(user.email, 'sehv-sifre').expect(401);
    const missing = await api.client().login('yoxdur@sehne.test').expect(401);
    expect(wrong.body).toEqual(missing.body);
  });

  it('cookie-lər JavaScript-ə bağlıdır, cavabda açar yoxdur', async () => {
    const user = await api.createUser('STUDENT');
    const response = await api.client().login(user.email.toUpperCase()).expect(200);
    expect(response.body).toEqual({ state: 'ready' });
    for (const item of response.headers['set-cookie'] as unknown as string[]) expect(item).toMatch(/HttpOnly; SameSite=Lax/);
  });

  it('çox cəhddən sonra 429 verir', async () => {
    const user = await api.createUser('STUDENT');
    const http = api.client();
    for (let i = 0; i < 8; i++) await http.login(user.email, 'sehv-sifre').expect(401);
    await http.login(user.email).expect(429);
    await api.client().login(user.email).expect(200);
  });

  it('çıxışdan sonra köhnə cookie işləmir', async () => {
    const user = await api.createUser('STUDENT');
    const http = api.client();
    const access = cookieOf(await http.login(user.email), 'at')!;
    await http.post('/auth/logout').expect(204);
    await http.get('/auth/me').expect(401);
    await api.client().get('/auth/me').set('Cookie', access).expect(401);
  });
});

describe('yenilənmə açarı', () => {
  it('hər dəfə dəyişir, köhnəsi təkrar işlədiləndə giriş bağlanır', async () => {
    const user = await api.createUser('STUDENT');
    const http = api.client();
    const old = cookieOf(await http.login(user.email), 'rt')!;
    // Kukisiz sorğunun gec gələn cavabı təzə girişi silməməlidir.
    expect((await api.client().post('/auth/refresh').expect(401)).headers['set-cookie']).toBeUndefined();
    const fresh = cookieOf(await http.post('/auth/refresh').expect(204), 'rt')!;
    expect(fresh).not.toBe(old);
    // İki tab eyni anda yeniləyəndə istifadəçi çıxarılmır.
    await api.client().post('/auth/refresh').set('Cookie', old).expect(204);
    await api.prisma.session.updateMany({ where: { userId: user.id }, data: { rotatedAt: new Date(Date.now() - 60_000) } });
    await api.client().post('/auth/refresh').set('Cookie', old).expect(401);
    await http.get('/auth/me').expect(401);
    await http.post('/auth/refresh').expect(401);
  });
});

describe('şifrə', () => {
  it('bərpa linki bir dəfə işləyir və bütün cihazlardan çıxarır', async () => {
    const student = await api.signIn('STUDENT');
    await api.client().post('/auth/password/forgot', { email: student.user.email }).expect(204);
    await vi.waitFor(() => expect(api.mails.some((mail) => mail.email === student.user.email)).toBe(true));
    const { token } = api.mails.find((mail) => mail.email === student.user.email)!;
    await api.client().post('/auth/password/link', { token }).expect(200);
    await api.client().post('/auth/password/set', { token, password: 'qisa' }).expect(400);
    await api.client().post('/auth/password/set', { token, password: NEW }).expect(204);
    await api.client().post('/auth/password/set', { token, password: NEW }).expect(410);
    await student.get('/auth/me').expect(401);
    await api.client().login(student.user.email).expect(401);
    await api.client().login(student.user.email, NEW).expect(200);
  });

  it('olmayan e-poçt üçün də eyni cavab gəlir', async () => {
    const before = api.mails.length;
    await api.client().post('/auth/password/forgot', { email: 'yoxdur@sehne.test' }).expect(204);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(api.mails.length).toBe(before);
  });

  it('dəyişəndə hazırkı şifrə tələb olunur, başqa cihazlar çıxır', async () => {
    const phone = await api.signIn('STUDENT');
    const laptop = api.client();
    await laptop.login(phone.user.email).expect(200);
    await laptop.post('/auth/password/change', { current: 'sehv', password: NEW }).expect(400);
    await laptop.post('/auth/password/change', { current: PASSWORD, password: NEW }).expect(204);
    await laptop.get('/auth/me').expect(200);
    await phone.get('/auth/me').expect(401);
  });
});

describe('cihazlar', () => {
  it('yalnız öz cihazını bağlaya bilir', async () => {
    const [mine, other] = [await api.signIn('STUDENT'), await api.signIn('STUDENT')];
    const [device] = (await other.get('/auth/sessions').expect(200)).body;
    expect(device).toMatchObject({ current: true });
    await mine.send('delete', `/auth/sessions/${device.id}`).expect(404);
    await other.get('/auth/me').expect(200);
  });
});

describe('iki mərhələli giriş', () => {
  it('qurulur, kod istəyir, kod və ehtiyat kodu təkrar işləmir', async () => {
    const teacher = await api.signIn('TEACHER');
    const { secret, qr } = (await teacher.post('/auth/mfa/setup').expect(200)).body;
    expect(qr).toContain('<svg');
    await teacher.post('/auth/mfa/enable', { code: '000000' }).expect(400);
    const code = totpCode(secret);
    const { recoveryCodes } = (await teacher.post('/auth/mfa/enable', { code }).expect(200)).body;
    expect(recoveryCodes).toHaveLength(8);
    const stored = await api.prisma.user.findUniqueOrThrow({ where: { id: teacher.user.id } });
    expect(stored.mfaSecret).not.toContain(secret);

    const http = api.client();
    expect((await http.login(teacher.user.email).expect(200)).body).toEqual({ state: 'mfa' });
    expect((await http.get('/auth/me').expect(200)).body).toMatchObject({ state: 'mfa', name: '', email: '', roles: [] });
    expect((await http.get('/teacher').expect(403)).body.code).toBe('MFA_REQUIRED');
    await http.post('/auth/mfa/setup').expect(403);
    await http.post('/auth/mfa/verify', { code }).expect(400);
    await http.post('/auth/mfa/verify', { code: totpCode(secret, Date.now() + 30_000) }).expect(204);
    await http.get('/teacher').expect(200);

    const lost = api.client();
    await lost.login(teacher.user.email).expect(200);
    await lost.post('/auth/mfa/verify', { code: recoveryCodes[0].toUpperCase() }).expect(204);
    const again = api.client();
    await again.login(teacher.user.email).expect(200);
    await again.post('/auth/mfa/verify', { code: recoveryCodes[0] }).expect(400);
  });

  it('məcburi olanda müəllim qurmadan kabinetə keçmir, şagirdə isə mane olmur', async () => {
    const strict = await startApp({ MFA_ENFORCED: true });
    try {
      const teacher = await strict.signIn('TEACHER');
      expect((await teacher.get('/teacher').expect(403)).body.code).toBe('MFA_SETUP_REQUIRED');
      expect((await teacher.get('/auth/me').expect(200)).body.state).toBe('mfa_setup');
      const { secret } = (await teacher.post('/auth/mfa/setup').expect(200)).body;
      await teacher.post('/auth/mfa/enable', { code: totpCode(secret) }).expect(200);
      await teacher.get('/teacher').expect(200);
      await teacher.post('/auth/mfa/disable', { password: PASSWORD }).expect(409);
      const student = await strict.signIn('STUDENT');
      await student.get('/student').expect(200);
    } finally {
      await strict.app.close();
    }
  });
});
