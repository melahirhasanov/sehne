import type { Role } from '@sehne/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RateLimitService } from '../src/common/rate-limit.service.js';
import { startApp } from './harness.js';

let api: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  api = await startApp();
});
afterAll(() => api.app.close());
const newUser = (roles: Role[]) => ({ name: 'Yeni Adam', email: `yeni-${Math.random().toString(36).slice(2)}@sehne.test`, roles });

describe('istifadəçi yaratmaq', () => {
  it('dəvət alan şəxs şifrəni özü qoyur və girir', async () => {
    const admin = await api.signIn('ADMIN');
    const input = newUser(['TEACHER']);
    const created = await admin.post('/admin/users', input).expect(201);
    expect(created.body).toEqual({ id: expect.any(String), mailSent: true });
    await admin.post('/admin/users', input).expect(409);
    const mail = api.mails.find((item) => item.email === input.email)!;
    expect(mail.kind).toBe('INVITE');
    const http = api.client();
    await http.post('/auth/password/set', { token: mail.token, password: 'oz-sifrem-burada-1' }).expect(204);
    await http.login(input.email, 'oz-sifrem-burada-1').expect(200);
    await http.get('/teacher').expect(200);
  });

  it('heç kim özündən yuxarı rol verə bilmir', async () => {
    const admin = await api.signIn('ADMIN');
    await admin.post('/admin/users', newUser(['SUPER_ADMIN'])).expect(403);
    await admin.post('/admin/users', newUser(['STUDENT', 'ADMIN'])).expect(403);
    const student = await api.createUser('STUDENT');
    await admin.put(`/admin/users/${student.id}/roles`, { roles: ['ADMIN'] }).expect(403);
    const manager = await api.signIn('COURSE_MANAGER');
    await manager.post('/admin/users', newUser(['TEACHER'])).expect(403);
    await manager.post('/admin/users', newUser(['STUDENT'])).expect(201);
  });
});

describe('istifadəçini idarə etmək', () => {
  it('blok dərhal işləyir', async () => {
    const [admin, student] = [await api.signIn('ADMIN'), await api.signIn('STUDENT')];
    await admin.post(`/admin/users/${student.user.id}/block`).expect(204);
    await student.get('/auth/me').expect(401);
    await student.post('/auth/refresh').expect(401);
    expect((await api.client().login(student.user.email).expect(403)).body.code).toBe('ACCOUNT_BLOCKED');
    await admin.post(`/admin/users/${student.user.id}/unblock`).expect(204);
    await student.get('/auth/me').expect(401);
    await api.client().login(student.user.email).expect(200);
  });

  it('rol dəyişəndə köhnə bölmə bağlanır, valideyn bağlantısı silinir', async () => {
    const [admin, parent, child] = [await api.signIn('ADMIN'), await api.signIn('PARENT'), await api.createUser('STUDENT')];
    await admin.put(`/admin/users/${parent.user.id}/children`, { studentIds: [child.id] }).expect(204);
    await admin.put(`/admin/users/${parent.user.id}/children`, { studentIds: [admin.user.id] }).expect(400);
    await admin.put(`/admin/users/${parent.user.id}/roles`, { roles: ['TEACHER'] }).expect(204);
    await parent.get('/parent/children').expect(403);
    await parent.get('/teacher').expect(200);
    expect(await api.prisma.parentStudent.count({ where: { parentId: parent.user.id } })).toBe(0);
  });

  it('admin başqa admini və özünü dəyişə bilmir', async () => {
    const [admin, colleague, boss] = [await api.signIn('ADMIN'), await api.createUser('ADMIN'), await api.createUser('SUPER_ADMIN')];
    await admin.post(`/admin/users/${colleague.id}/block`).expect(403);
    await admin.post(`/admin/users/${boss.id}/link`).expect(403);
    await admin.post(`/admin/users/${admin.user.id}/block`).expect(409);
  });

  it('kurs meneceri işçiləri görmür', async () => {
    const [manager, admin, student] = [await api.signIn('COURSE_MANAGER'), await api.createUser('ADMIN'), await api.createUser('STUDENT')];
    await manager.get(`/admin/users/${admin.id}`).expect(404);
    await manager.get(`/admin/users/${student.id}`).expect(200);
    const list = (await manager.get('/admin/users').expect(200)).body.items as { roles: Role[] }[];
    expect(list.every((user) => !user.roles.some((role) => ['ADMIN', 'SUPER_ADMIN', 'COURSE_MANAGER'].includes(role)))).toBe(true);
  });

  it('iki super admin eyni anda bir-birini bağlaya bilmir', async () => {
    await api.prisma.user.updateMany({ where: { roles: { some: { roleKey: 'SUPER_ADMIN' } } }, data: { blockedAt: new Date() } });
    const [a, b] = [await api.signIn('SUPER_ADMIN'), await api.signIn('SUPER_ADMIN')];
    const results = await Promise.all([a.post(`/admin/users/${b.user.id}/block`), b.post(`/admin/users/${a.user.id}/block`)]);
    expect(results.filter((item) => item.status === 204)).toHaveLength(1);
    expect(await api.prisma.user.count({ where: { blockedAt: null, roles: { some: { roleKey: 'SUPER_ADMIN' } } } })).toBe(1);
  });
});

describe('cavablarda sirr yoxdur', () => {
  it('siyahı, təfərrüat və jurnal şifrə və açar göstərmir', async () => {
    const admin = await api.signIn('ADMIN');
    const { id } = (await admin.post('/admin/users', newUser(['STUDENT'])).expect(201)).body;
    for (const path of ['/admin/users', `/admin/users/${id}`, '/admin/audit', '/auth/me', '/auth/sessions']) {
      const { text } = await admin.get(path).expect(200);
      expect(text).not.toMatch(/argon2|passwordHash|mfaSecret|refreshHash|tokenHash/);
    }
  });
});

describe('əməliyyat jurnalı', () => {
  it('kim, nəyi, hansı dəyərdən hansına dəyişdiyini yazır', async () => {
    const [admin, student] = [await api.signIn('ADMIN'), await api.createUser('STUDENT')];
    await admin.put(`/admin/users/${student.id}/roles`, { roles: ['STUDENT', 'PARENT'] }).expect(204);
    const { items } = (await admin.get(`/admin/audit?userId=${student.id}`).expect(200)).body;
    expect(items[0]).toMatchObject({ action: 'user.roles_changed', actor: { id: admin.user.id }, target: student.name, before: ['STUDENT'], after: ['STUDENT', 'PARENT'] });
  });

  it('bazada qeydi dəyişmək və silmək olmur', async () => {
    await expect(api.prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);
    await expect(api.prisma.auditLog.updateMany({ data: { ip: 'x' } })).rejects.toThrow(/append-only/);
  });
});

describe('şəxsi məlumat', () => {
  it('hər kəs öz məlumatını, valideyn uşağınınkını alır, sirr və başqası düşmür', async () => {
    const [student, parent, other] = [await api.signIn('STUDENT'), await api.signIn('PARENT'), await api.signIn('STUDENT')];
    await api.prisma.parentStudent.create({ data: { parentId: parent.user.id, studentId: student.user.id } });
    const { text } = await parent.get('/auth/my-data.json').expect(200);
    expect(text).toContain(student.user.email);
    expect(text).not.toContain(other.user.email);
    expect(text).not.toMatch(/passwordHash|mfaSecret|refreshHash|argon2/);
  });

  it('silinmə yalnız super adminindir, e-poçt təsdiqi istəyir, izi qalmır, ödəniş adsız qalır', async () => {
    const [boss, admin, student, teacher] = [await api.signIn('SUPER_ADMIN'), await api.signIn('ADMIN'), await api.signIn('STUDENT'), await api.signIn('TEACHER')];
    const course = await api.prisma.course.create({ data: { name: 'Silinmə', description: '', searchText: 'silinme' } });
    const group = await api.prisma.courseGroup.create({ data: { courseId: course.id, name: 'S1', startsOn: new Date('2026-01-01'), endsOn: new Date('2027-01-01'), policy: {} } });
    const studentId = student.user.id;
    await api.prisma.enrollment.create({ data: { groupId: group.id, studentId } });
    await api.prisma.invoice.create({ data: { number: `S-${studentId}`, studentId, groupId: group.id, period: '2026-01', amount: 8000, dueOn: new Date('2026-01-05') } });
    await api.prisma.notification.create({ data: { userId: studentId, kind: 'grade', key: 'x', title: 'Gizli', text: '', href: '' } });
    const url = `/admin/users/${studentId}/erase`;
    await admin.post(url, { email: student.user.email }).expect(403);
    await boss.post(url, { email: 'sehv@sehne.test' }).expect(400);
    await boss.post(url, { email: student.user.email }).expect(204);
    await student.get('/auth/me').expect(401);
    const left = await api.prisma.user.findUniqueOrThrow({ where: { id: studentId }, include: { enrollments: true, notifications: true, invoices: true, roles: true } });
    expect(left).toMatchObject({ name: 'Silinmiş hesab', passwordHash: null, enrollments: [], notifications: [], roles: [] });
    expect(left.email).not.toBe(student.user.email);
    expect(left.invoices).toHaveLength(1);
    await boss.post(`/admin/users/${boss.user.id}/erase`, { email: boss.user.email }).expect(409);
    await boss.post(`/admin/users/${teacher.user.id}/erase`, { email: teacher.user.email }).expect(204);
  });
});

it('köhnə girişlər və sayğaclar silinir, işlək giriş qalır', async () => {
  const { user, get } = await api.signIn('STUDENT');
  const [live] = await api.prisma.session.findMany({ where: { userId: user.id } });
  const { refreshHash, userId, ip, userAgent, expiresAt } = live!;
  const rest = { userId, ip, userAgent, expiresAt };
  const old = new Date(Date.now() - 31 * 86_400_000);
  await api.prisma.session.create({ data: { ...rest, refreshHash: `${refreshHash}-1`, expiresAt: old } });
  await api.prisma.session.create({ data: { ...rest, refreshHash: `${refreshHash}-2`, revokedAt: old } });
  await api.prisma.session.create({ data: { ...rest, refreshHash: `${refreshHash}-3`, revokedAt: new Date() } });
  await api.app.get(RateLimitService).sweep();
  const left = await api.prisma.session.findMany({ where: { userId: user.id } });
  expect(left.map((row) => row.refreshHash).sort()).toEqual([refreshHash, `${refreshHash}-3`].sort());
  await get('/auth/me').expect(200);
});
