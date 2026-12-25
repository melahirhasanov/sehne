import { randomUUID } from 'node:crypto';
import { type Achievement, type CoursePageInput, DEFAULT_POLICY, EMPTY_TEXT, type FinanceReport, type GroupCertificates, type GroupFeeInput, type InvoiceRow, type NoticePage, type PracticeSet, type QuestionInput, type TopicRow } from '@sehne/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FeesService } from '../src/finance/fees.service.js';
import { bakuDate, monthOf } from '../src/finance/billing.js';
import { NoticesService } from '../src/notices/notices.service.js';
import { MailQueue } from '../src/tickets/mail-queue.service.js';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY);
let api: App;
let manager: Client;
/** Mühasib rolunun icazəsini access.test.ts dəyişir, ona görə burada admin işləyir. */
let accountant: Client;
let teacher: Client;
beforeAll(async () => {
  api = await startApp();
  [manager, accountant, teacher] = await Promise.all([api.signIn('COURSE_MANAGER'), api.signIn('ADMIN'), api.signIn('TEACHER')]);
});
afterAll(() => api.app.close());

async function setup(count = 1, from = -60, to = 60) {
  const students = await Promise.all(Array.from({ length: count }, () => api.signIn('STUDENT')));
  const course = (await manager.post('/admin/courses', { name: `Kurs ${randomUUID().slice(0, 6)}`, description: '', archived: false }).expect(201)).body.id as string;
  const group = (await manager.post(`/admin/courses/${course}/groups`, { name: 'B1', startsOn: bakuDate(at(from)), endsOn: bakuDate(at(to)), teacherIds: [teacher.user.id], schedule: [], policy: DEFAULT_POLICY, archived: false }).expect(201)).body.id as string;
  await api.prisma.enrollment.createMany({ data: students.map(({ user }) => ({ groupId: group, studentId: user.id, joinedAt: at(from) })) });
  return { course, group, students: students as [Client, ...Client[]] };
}
const parentOf = async (student: Client) => {
  const parent = await api.signIn('PARENT');
  await api.prisma.parentStudent.create({ data: { parentId: parent.user.id, studentId: student.user.id } });
  return parent;
};
const notices = async (who: Client) => ((await who.get('/notices').expect(200)).body as NoticePage).items;
const sweep = (now = new Date()) => api.app.get(NoticesService).sweep(now, true);

describe('kursun açıq səhifəsi', () => {
  it('gizli kurs görünmür, müraciət edən qrupa keçir və dəvət alır', async () => {
    const { course, group } = await setup();
    const page = (await manager.get(`/admin/courses/${course}/page`).expect(200)).body.page as CoursePageInput;
    await api.client().get(`/course-pages/${page.slug}`).expect(404);
    await manager.put(`/admin/courses/${course}/page`, { ...page, visible: true }).expect(400);
    await manager.put(`/admin/courses/${course}/page`, { ...page, visible: true, summary: { ...EMPTY_TEXT, az: 'Qısa' }, program: [{ az: 'Zamanlar', ru: '', en: '' }], price: 8000 }).expect(204);
    expect((await api.client().get(`/course-pages/${page.slug}?lang=ru`).expect(200)).body).toMatchObject({ price: 8000, program: ['Zamanlar'], translated: false, groups: [{ teachers: [teacher.user.name] }] });
    expect((await api.client().get('/course-pages').expect(200)).body.some((item: { slug: string }) => item.slug === page.slug)).toBe(true);

    const email = `yeni-${randomUUID().slice(0, 8)}@sehne.test`;
    const form = { name: 'Nigar Quliyeva', age: 15, email, phone: '+994 50 123 45 67', message: '', lang: 'az' };
    await api.client().post(`/course-pages/${page.slug}/applications`, { ...form, phone: '12' }).expect(400);
    await api.client().post(`/course-pages/${page.slug}/applications`, form).expect(204);
    const row = async () => ((await manager.get('/admin/applications').expect(200)).body as { id: string; email: string; status: string }[]).find((item) => item.email === email)!;
    await manager.post(`/admin/applications/${(await row()).id}/accept`, { groupId: group }).expect(204);
    await manager.post(`/admin/applications/${(await row()).id}/accept`, { groupId: group }).expect(409);
    expect((await row()).status).toBe('ACCEPTED');
    const user = await api.prisma.user.findUniqueOrThrow({ where: { email }, include: { enrollments: true, roles: true } });
    expect(user).toMatchObject({ passwordHash: null, enrollments: [{ groupId: group }], roles: [{ roleKey: 'STUDENT' }] });
    await api.app.get(MailQueue).drain();
    expect(api.mails.filter((item) => item.email === email && item.kind === 'INVITE')).toHaveLength(1);
    expect(api.letters.filter((item) => item.to === email)).toHaveLength(1);
  });

  it('işçinin e-poçtu ilə müraciət onun hesabına şagird rolu vermir', async () => {
    const { course, group } = await setup();
    const page = (await manager.get(`/admin/courses/${course}/page`).expect(200)).body.page as CoursePageInput;
    await manager.put(`/admin/courses/${course}/page`, { ...page, visible: true, summary: { ...EMPTY_TEXT, az: 'Qısa' } }).expect(204);
    await api.client().post(`/course-pages/${page.slug}/applications`, { name: 'Kimsə', age: null, email: teacher.user.email, phone: '0501234567', lang: 'az' }).expect(204);
    const { id } = await api.prisma.courseApplication.findFirstOrThrow({ where: { email: teacher.user.email } });
    await manager.post(`/admin/applications/${id}/accept`, { groupId: group }).expect(409);
    expect((await api.prisma.courseApplication.findUniqueOrThrow({ where: { id } })).status).toBe('NEW');
  });
});

describe('zəif mövzu və məşq', () => {
  const letter = (value: string) => value.repeat(8);
  const question = (topic: string, text: string): QuestionInput => ({ text, fileId: null, topic, difficulty: 'EASY', tags: [], explanation: 'çünki', answer: { type: 'SINGLE', options: ['a', 'b'].map((value) => ({ id: letter(value), text: value })), correct: letter('b') } });

  it('quizdən zəif mövzu tapılır, məşqdə cavab yalnız cavabdan sonra gəlir', async () => {
    const { group, students: [student] } = await setup();
    const topic = `Zamanlar ${randomUUID().slice(0, 6)}`;
    const input = { title: 'Quiz', text: '', mode: 'FREE', opensAt: null, dueAt: at(1).toISOString(), minutes: null, attempts: 1, shuffleQuestions: false, shuffleOptions: false, proctor: false, teams: 0, goal: 50, seconds: null, bonus: false, review: false, paper: { questions: ['bir', 'iki', 'üç'].map((text) => ({ points: 1, question: question(topic, text) })), pools: [] }, lessonId: null, published: true };
    const { body } = await teacher.post(`/teacher/groups/${group}/quizzes`, input);
    expect(body).toHaveProperty('id');
    const attempt = (await student.post(`/student/quizzes/${body.id}/attempts`).expect(201)).body.id as string;
    const paper = (await student.get(`/student/attempts/${attempt}`).expect(200)).body;
    const first = paper.questions[0];
    await student.put(`/student/attempts/${attempt}/answers`, { answers: [{ questionId: first.id, value: letter('b') }] });
    await student.post(`/student/attempts/${attempt}/submit`).expect((response) => expect(response.status).toBeLessThan(300));
    const topics = async () => ((await student.get('/student/topics').expect(200)).body as TopicRow[]).find((row) => row.topic === topic);
    // Quiz davam edir: nəticə sızmır.
    expect(await topics()).toBeUndefined();
    await api.prisma.assignment.update({ where: { id: body.id }, data: { dueAt: at(-0.01) } });
    expect(await topics()).toMatchObject({ percent: 33, answers: 3, weak: true, questions: 0 });
    const url = `/student/practice?topic=${encodeURIComponent(topic)}`;
    await student.get(url).expect(404);

    // Müəllim bank sualını məşqə açır.
    const bank = (await teacher.post('/teacher/bank', question(topic, 'bankdan')).expect(201)).body.id as string;
    await student.get(url).expect(404);
    await (await api.signIn('TEACHER')).put(`/teacher/bank/${bank}/practice`, { on: true }).expect(404);
    await teacher.put(`/teacher/bank/${bank}/practice`, { on: true }).expect(204);
    const set = (await student.get(url).expect(200)).body as PracticeSet;
    expect(set.questions).toHaveLength(1);
    expect(JSON.stringify(set)).not.toMatch(/çünki|correct/);
    await (await api.signIn('STUDENT')).post(`/student/practice/${bank}`, { value: letter('b') }).expect(404);
    await student.post(`/student/practice/${bank}`, { value: 'yad cavab' }).expect(400);
    expect((await student.post(`/student/practice/${bank}`, { value: letter('b') }).expect(200)).body).toMatchObject({ share: 1, solution: { explanation: 'çünki' } });
    expect((await topics())!.practiced).toEqual({ answers: 1, percent: 100 });
    // Məşq qiymətə düşmür.
    expect((await topics())!.percent).toBe(33);
    const list = (await student.get('/student/achievements').expect(200)).body as Achievement[];
    expect(list.find((item) => item.key === 'practice_20')).toMatchObject({ now: 1, goal: 20 });
    expect(list.find((item) => item.key === 'first_work')!.earnedAt).not.toBeNull();
  });
});

describe('bildirişlər', () => {
  it('qayıb valideynə bir dəfə gedir, qiymətin özü yazılmır', async () => {
    const { group, students: [student] } = await setup();
    const parent = await parentOf(student);
    const lesson = await api.prisma.lesson.create({ data: { groupId: group, place: '', link: '', startsAt: at(-0.1), endsAt: at(-0.06) } });
    await api.prisma.attendance.create({ data: { lessonId: lesson.id, studentId: student.user.id, status: 'ABSENT' } });
    // Yazılan kimi yox: müəllim səhvini düzəldə bilsin.
    await sweep();
    expect(await notices(parent)).toHaveLength(0);
    const later = new Date(Date.now() + 20 * 60_000);
    await sweep(later);
    await sweep(later);
    expect(await notices(parent)).toMatchObject([{ kind: 'absent', read: false, href: `/valideyn/ovlad/${student.user.id}` }]);
    expect(await notices(student)).toHaveLength(0);
    const [first] = await notices(parent);
    await student.post(`/notices/${first!.id}/read`).expect(404);
    await parent.post(`/notices/${first!.id}/read`).expect(204);
    expect((await parent.get('/notices/unread').expect(200)).body).toEqual({ unread: 0 });
    await api.app.get(MailQueue).drain();
    expect(api.letters.filter((item) => item.to === parent.user.email)).toHaveLength(1);
  });

  it('həftəlik xülasə yalnız istəyən valideynə, bir dəfə gedir', async () => {
    const { students: [student] } = await setup();
    const [yes, no] = [await parentOf(student), await parentOf(student)];
    await no.put('/notices/settings', { mail: true, weekly: false }).expect(204);
    // Test bazası təmizdir, bu həftənin açarı hələ yoxdur. Bazar, Bakıda 18:30.
    const now = new Date();
    const sunday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ((7 - now.getUTCDay()) % 7 || 7), 14, 30));
    await sweep(sunday);
    await sweep(sunday);
    await api.app.get(MailQueue).drain();
    const to = (who: Client) => api.letters.filter((item) => item.to === who.user.email && item.subject === 'Övladının həftəsi');
    expect(to(yes)).toHaveLength(1);
    expect(to(yes)[0]!.text).toContain(student.user.name);
    expect(to(no)).toHaveLength(0);
  });

  it('toplu elan seçilən qrupa və valideynlərə gedir', async () => {
    const { group, students: [student] } = await setup();
    const parent = await parentOf(student);
    const outsider = await api.signIn('STUDENT');
    expect((await manager.post('/admin/broadcasts', { title: 'Sabah dərs yoxdur', text: 'Bayramdır', audience: { groupId: group, parents: true }, mail: false }).expect(200)).body).toEqual({ people: 2 });
    for (const who of [student, parent]) expect(await notices(who)).toMatchObject([{ kind: 'broadcast', title: 'Sabah dərs yoxdur' }]);
    expect(await notices(outsider)).toHaveLength(0);
    await student.post('/admin/broadcasts', {}).expect(403);
  });
});

describe('kurs haqqı', () => {
  const plan = (extra: Partial<GroupFeeInput> = {}): GroupFeeInput => ({ monthlyFee: 8000, feeDay: 5, students: [], teachers: [], ...extra });
  /** Bu ay cədvəldə 4 dərs var, ona görə tam məbləğ yazılır. */
  const lessons = async (group: string) => {
    const from = new Date(`${monthOf(new Date())}-01T10:00:00+04:00`).getTime();
    await api.prisma.lesson.createMany({ data: [1, 8, 15, 22].map((day) => ({ groupId: group, place: '', link: '', startsAt: new Date(from + day * DAY), endsAt: new Date(from + day * DAY + 3_600_000) })) });
  };
  const mine = async (who: Client) => (await who.get('/my/invoices').expect(200)).body as { items: InvoiceRow[]; debt: number };

  it('ayda bir hesab yaranır, valideyn demo kartla ödəyir, sınaq pulu real gəlirə qarışmır', async () => {
    const { group, students: [student, special] } = await setup(2);
    await lessons(group);
    const parent = await parentOf(student);
    await manager.put(`/admin/groups/${group}/fee`, plan()).expect(403);
    await accountant.put(`/admin/groups/${group}/fee`, plan({ students: [{ id: special!.user.id, fee: 5000 }], teachers: [{ id: teacher.user.id, lessonFee: 2000 }] })).expect(204);
    await api.app.get(FeesService).sweep(new Date(), true);
    await api.app.get(FeesService).sweep(new Date(), true);
    expect(await mine(special!)).toMatchObject({ debt: 5000, items: [{ amount: 5000 }] });
    const { items: [invoice], debt } = await mine(parent);
    expect({ debt, amount: invoice!.amount, student: invoice!.student.id }).toEqual({ debt: 8000, amount: 8000, student: student.user.id });
    await special!.post(`/my/invoices/${invoice!.id}/pay`).expect(404);
    const { url } = (await parent.post(`/my/invoices/${invoice!.id}/pay`).expect(200)).body as { url: string };
    const ref = url.split('/').at(-1)!;
    expect((await api.client().get(`/demo-bank/${ref}`).expect(200)).body).toMatchObject({ amount: 8000, order: '' });
    await api.client().post(`/demo-bank/${ref}`, { scenario: 'success' }).expect(200);
    expect((await mine(student)).items[0]).toMatchObject({ state: 'paid', method: 'online', demo: true });
    await parent.post(`/my/invoices/${invoice!.id}/pay`).expect(409);
    const report = async (demo: 0 | 1) => (await accountant.get(`/admin/finance?demo=${demo}`).expect(200)).body as FinanceReport;
    expect((await report(1)).groups.find((row) => row.id === group)).toMatchObject({ billed: 13_000, paid: 8000 });
    expect((await report(0)).groups.find((row) => row.id === group)).toMatchObject({ billed: 13_000, paid: 0 });
    await accountant.post(`/admin/invoices/${invoice!.id}/refund`).expect(204);
    expect((await mine(student)).items).toHaveLength(0);
    await accountant.post(`/admin/invoices/${invoice!.id}/refund`).expect(409);
    // Bağlanmış hesab bu ay yenidən yaranmır.
    await api.app.get(FeesService).sweep(new Date(), true);
    expect(await api.prisma.invoice.count({ where: { studentId: student.user.id } })).toBe(1);
    await accountant.get('/admin/finance.xlsx').expect(200);
  });

  it('nağd ödəniş real gəlirdir, ikinci dəfə yazılmır', async () => {
    const { group, students: [student] } = await setup();
    await lessons(group);
    await accountant.put(`/admin/groups/${group}/fee`, plan()).expect(204);
    const [invoice] = (await mine(student)).items;
    const both = await Promise.all([1, 2].map(() => accountant.post(`/admin/invoices/${invoice!.id}/cash`)));
    expect(both.map((item) => item.status).sort()).toEqual([204, 409]);
    expect((await mine(student)).items[0]).toMatchObject({ state: 'paid', method: 'cash', demo: false });
    expect((await accountant.get(`/admin/invoices?q=${invoice!.number}`).expect(200)).body).toMatchObject({ total: 1 });
    await student.get('/admin/invoices').expect(403);
  });

  it('admin istəsə, uzun gecikən borc qrupu bağlayır, ödəyəndə açılır', async () => {
    const { group, students: [student] } = await setup();
    await lessons(group);
    await accountant.put(`/admin/groups/${group}/fee`, plan()).expect(204);
    const [invoice] = (await mine(student)).items;
    await api.prisma.invoice.update({ where: { id: invoice!.id }, data: { dueOn: at(-20) } });
    await student.get(`/groups/${group}`).expect(200);
    const boss = await api.signIn('SUPER_ADMIN');
    const site = (await boss.get('/admin/site').expect(200)).body;
    await boss.put('/admin/site', { ...site, blockAfterDays: 14 }).expect(204);
    try {
      expect(JSON.stringify((await student.get(`/groups/${group}`).expect(403)).body)).toContain('FEE_OVERDUE');
      await accountant.post(`/admin/invoices/${invoice!.id}/cash`).expect(204);
      await student.get(`/groups/${group}`).expect(200);
      await (await api.signIn('CONTENT_EDITOR')).put('/admin/site', { ...site, blockAfterDays: 3 }).expect(403);
    } finally {
      await boss.put('/admin/site', site).expect(204);
    }
  });
});

describe('admin icmalı', () => {
  it('hər kəs yalnız icazəsi olan hissəni görür, bu günkü dərs siyahıdadır', async () => {
    const { group } = await setup();
    const lesson = await api.prisma.lesson.create({ data: { groupId: group, place: '', link: '', startsAt: at(0), endsAt: at(0.01) } });
    const { body } = await manager.get('/admin/today').expect(200);
    expect(body).toMatchObject({ events: null, sales: null, todo: { requests: null, refunds: null, overdue: null } });
    expect(body.lessons.map((row: { id: string }) => row.id)).toContain(lesson.id);
    expect(body.students.active).toBeGreaterThan(0);
    expect((await accountant.get('/admin/today').expect(200)).body.sales).toMatchObject({ tickets: expect.any(Number), demo: expect.any(Number) });
    await teacher.get('/admin/today').expect(403);
  });
});

describe('kurs sertifikatı və diplom', () => {
  it('bal həddinə görə sertifikat və ya diplom verilir, kurs bitməyibsə verilmir', async () => {
    const { course, group, students } = await setup(3, -60, 5);
    await manager.put(`/admin/courses/${course}/certificate-rules`, { certificates: true, passPercent: 60, diplomaPercent: 85 }).expect(204);
    const work = await api.prisma.assignment.create({ data: { groupId: group, title: 'Yekun iş', maxPoints: 100, latePolicy: 'ACCEPT', latePenalty: 0, rubric: [], text: '', online: false, category: 'ASSIGNMENT', dueAt: at(-10), publishedAt: at(-20) } });
    await api.prisma.submission.createMany({ data: [90, 70, 40].map((percent, index) => ({ assignmentId: work.id, studentId: students[index]!.user.id, points: percent, percent, gradedAt: new Date() })) });
    const read = async () => (await manager.get(`/admin/groups/${group}/certificates`).expect(200)).body as GroupCertificates;
    const byStudent = async () => { const { rows } = await read(); return students.map(({ user }) => rows.find((row) => row.id === user.id)!); };
    expect((await byStudent()).map((row) => row.suggested)).toEqual(['DIPLOMA', 'COURSE', null]);
    const issue = (...ids: string[]) => manager.post(`/admin/groups/${group}/certificates`, { studentIds: ids });
    await issue(students[0].user.id).expect(409);
    await api.prisma.courseGroup.update({ where: { id: group }, data: { endsOn: at(-2) } });
    await issue(students[2]!.user.id).expect(409);
    await issue(students[0].user.id, students[1]!.user.id).expect(204);
    const issued = (await byStudent()).map((row) => row.issued);
    expect(issued.map((row) => row?.kind)).toEqual(['DIPLOMA', 'COURSE', undefined]);
    expect((await students[0].get('/my/certificates').expect(200)).body).toMatchObject([{ kind: 'DIPLOMA', percent: 90 }]);
    // Valideyn uşağının sənədini görür.
    expect((await (await parentOf(students[0])).get('/my/certificates').expect(200)).body).toMatchObject([{ kind: 'DIPLOMA', percent: 90 }]);
    await api.client().get(`/certificates/${issued[0]!.code}/file.pdf`).expect(200);
    // Yenidən veriləndə nömrə dəyişmir.
    await manager.post(`/admin/certificates/${issued[0]!.code}/revoke`, { reason: 'Bal düzəldi' }).expect(204);
    await issue(students[0].user.id).expect(204);
    expect((await byStudent())[0]!.issued).toMatchObject({ code: issued[0]!.code, revoked: null });
  });
});
