import { type AssignmentInput, DEFAULT_POLICY, type GroupInput } from '@sehne/shared';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseFilesService } from '../src/courses/course-files.service.js';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const day = (days: number) => iso(days).slice(0, 10);
const NOBODY = '00000000-0000-7000-8000-000000000000';

let api: App;
let manager: Client;
let teacher: Client;
let outsider: Client;
beforeAll(async () => {
  api = await startApp();
  [manager, teacher, outsider] = await Promise.all([api.signIn('COURSE_MANAGER'), api.signIn('TEACHER'), api.signIn('TEACHER')]);
});
afterAll(() => api.app.close());

const groupInput = (extra: Partial<GroupInput> = {}): GroupInput => ({ name: 'B1 Axşam', startsOn: day(-60), endsOn: day(30), teacherIds: [teacher.user.id], schedule: [], policy: DEFAULT_POLICY, archived: false, ...extra });
async function newGroup(students: Client[] = [], extra: Partial<GroupInput> = {}) {
  const course = await manager.post('/admin/courses', { name: 'İngilis dili', description: '' }).expect(201);
  const group = await manager.post(`/admin/courses/${course.body.id}/groups`, groupInput(extra)).expect(201);
  if (students.length) await manager.post(`/admin/groups/${group.body.id}/students`, { studentIds: students.map((item) => item.user.id) }).expect(204);
  await api.prisma.enrollment.updateMany({ where: { groupId: group.body.id }, data: { joinedAt: new Date(Date.now() - 50 * DAY) } });
  return { id: group.body.id as string, courseId: course.body.id as string };
}
const work = (extra: Partial<AssignmentInput> = {}) => ({ title: 'Esse', text: 'Şəhərim haqqında yaz', category: 'ASSIGNMENT', online: true, dueAt: iso(3), maxPoints: 20, latePolicy: 'ACCEPT', latePenalty: 0, rubric: [], fileIds: [], published: true, ...extra });
const newWork = async (groupId: string, extra: Partial<AssignmentInput> = {}) => (await teacher.post(`/teacher/groups/${groupId}/assignments`, work(extra)).expect(201)).body.id as string;
const submit = (student: Client, id: string, extra: object = {}) => student.put(`/student/assignments/${id}/submission`, { text: 'Mənim cavabım', url: '', fileIds: [], ...extra });
const seen = async (id: string, student: Client) => (await teacher.get(`/teacher/assignments/${id}/students/${student.user.id}`).expect(200)).body.submission.submittedAt as string | null;
const grade = async (id: string, student: Client, points: number | null, extra: object = {}) => teacher.put(`/teacher/assignments/${id}/students/${student.user.id}`, { points, excused: false, rubric: [], feedback: '', seenAt: await seen(id, student), ...extra });
const average = async (student: Client, groupId: string) => (await student.get(`/student/groups/${groupId}/grades`).expect(200)).body.average as number | null;
const past = (id: string, days = 1) => api.prisma.assignment.update({ where: { id }, data: { dueAt: new Date(Date.now() - days * DAY) } });
const upload = (client: Client, name: string, data: Buffer) => client.send('post', '/course-files').attach('file', data, name);

describe('tapşırıqdan ortalamaya', () => {
  it('müəllim verir, şagird təhvil verir, qiymət və ortalamalar yenilənir', async () => {
    const [a, b, parent] = await Promise.all([api.signIn('STUDENT'), api.signIn('STUDENT'), api.signIn('PARENT')]);
    await api.prisma.parentStudent.create({ data: { parentId: parent.user.id, studentId: a.user.id } });
    const { id: group, courseId } = await newGroup([a, b]);
    const essay = await newWork(group);
    expect((await a.get('/student').expect(200)).body.works).toMatchObject([{ id: essay, state: 'open' }]);
    expect(await average(a, group)).toBeNull();

    await submit(a, essay).expect(204);
    expect((await teacher.get('/teacher').expect(200)).body.toCheck).toContainEqual(expect.objectContaining({ id: essay, pending: 1 }));
    expect(await average(a, group)).toBeNull();
    await (await grade(essay, a, 16, { feedback: 'Yaxşıdır' })).status;
    expect(await average(a, group)).toBe(80);
    expect((await a.get(`/student/assignments/${essay}`).expect(200)).body).toMatchObject({ canSubmit: false, submission: { state: 'graded', percent: 80, points: 16, feedback: 'Yaxşıdır' } });

    // Kağız üzərindəki imtahan və davamiyyət
    const exam = await newWork(group, { title: 'İmtahan', category: 'EXAM', online: false, maxPoints: 50, dueAt: iso(-1) });
    await teacher.put(`/teacher/assignments/${exam}/scores`, { scores: [{ studentId: a.user.id, points: 45, excused: false }, { studentId: b.user.id, points: 20, excused: false }] }).expect(204);
    const lesson = await teacher.post(`/teacher/groups/${group}/lessons`, { startsAt: iso(-2), endsAt: iso(-1.95), topic: 'Present Perfect', note: '', place: '', link: '', cancelled: false }).expect(201);
    await teacher.put(`/teacher/lessons/${lesson.body.id}/attendance`, { marks: [{ studentId: a.user.id, status: 'LATE' }, { studentId: b.user.id, status: 'EXCUSED' }] }).expect(204);
    // a: (80×25 + 90×40 + 70×10) / 75 = 84. b: esse hələ açıqdır, üzrlü qayıb sayılmır: 40.
    expect(await average(a, group)).toBe(84);
    expect(await average(b, group)).toBe(40);
    const journal = (await teacher.get(`/teacher/groups/${group}/journal`).expect(200)).body;
    expect(journal.average).toBe(62);
    expect(journal.rows.find((row: { student: { id: string } }) => row.student.id === a.user.id)).toMatchObject({ average: 84, categories: { ASSIGNMENT: 80, EXAM: 90, ATTENDANCE: 70, QUIZ: null }, attendance: { [lesson.body.id]: 'LATE' } });

    // Vaxt keçir: b-nin verilməyən essesi 0 olur. (0×25 + 40×40) / 65
    await past(essay);
    expect(await average(b, group)).toBeCloseTo(24.62, 2);
    await (await grade(essay, b, null, { excused: true })).status;
    expect(await average(b, group)).toBe(40);

    // Valideyn eyni rəqəmi görür, admin də
    expect((await parent.get(`/parent/children/${a.user.id}/groups/${group}`).expect(200)).body.average).toBe(84);
    expect((await parent.get(`/parent/children/${a.user.id}`).expect(200)).body.groups).toMatchObject([{ id: group, average: 84 }]);
    expect((await manager.get(`/admin/courses/${courseId}`).expect(200)).body).toMatchObject({ average: 62, list: [{ average: 62, students: 2 }] });

    // Qayda dəyişəndə hamısı yenidən hesablanır: yalnız imtahan
    await teacher.put(`/teacher/groups/${group}/policy`, { ...DEFAULT_POLICY, scale: 'FIVE', weights: { QUIZ: 0, ASSIGNMENT: 0, EXAM: 100, ATTENDANCE: 0 } }).expect(204);
    expect(await average(a, group)).toBe(90);
    await teacher.put(`/teacher/groups/${group}/policy`, { ...DEFAULT_POLICY, weights: { QUIZ: 0, ASSIGNMENT: 0, EXAM: 90, ATTENDANCE: 0 } }).expect(400);
    const log = await api.prisma.auditLog.findMany({ where: { action: 'grade.changed', targetId: b.user.id }, orderBy: { id: 'asc' } });
    expect(log.map((row) => (row.after as { grade: string }).grade)).toEqual(['20 / 50', 'EXCUSED']);
  });

  it('gecikmə cəriməsi yazılır, son tarix uzadılanda qiymət düzəlir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group, { latePolicy: 'PENALTY', latePenalty: 10 });
    await past(id, 1.5);
    await submit(student, id).expect(204);
    await (await grade(id, student, 20)).status;
    expect((await student.get(`/student/assignments/${id}`)).body.submission).toMatchObject({ percent: 80, points: 20, penalty: 20, late: true });
    await teacher.put(`/teacher/assignments/${id}`, work({ latePolicy: 'PENALTY', latePenalty: 10, dueAt: iso(1) })).expect(204);
    expect(await average(student, group)).toBe(100);
    await teacher.put(`/teacher/assignments/${id}`, work({ maxPoints: 40, dueAt: iso(1) })).expect(409);
  });

  it('bağlanan iş gec qəbul olunmur, geri qaytarılan iş isə olunur və gecikmiş sayılmır', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group, { latePolicy: 'CLOSED' });
    await submit(student, id).expect(204);
    await api.prisma.submission.updateMany({ where: { assignmentId: id }, data: { submittedAt: new Date(Date.now() - 2 * DAY), countedAt: new Date(Date.now() - 2 * DAY) } });
    await past(id);
    await submit(student, id, { text: 'Gec dəyişiklik' }).expect(409);
    await teacher.post(`/teacher/assignments/${id}/students/${student.user.id}/return`, { feedback: 'Sonluğu yaz', seenAt: await seen(id, student) }).expect(204);
    expect((await student.get(`/student/assignments/${id}`)).body).toMatchObject({ canSubmit: true, submission: { state: 'returned', feedback: 'Sonluğu yaz' } });
    await submit(student, id, { text: 'Düzəltdim' }).expect(204);
    expect((await teacher.get(`/teacher/assignments/${id}/students/${student.user.id}`)).body.submission).toMatchObject({ text: 'Düzəltdim', late: false, state: 'pending' });
  });

  it('şagird işi dəyişibsə, köhnə varianta qiymət yazılmır', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group);
    await submit(student, id).expect(204);
    const seenAt = await seen(id, student);
    await submit(student, id, { text: 'Yeni variant' }).expect(204);
    await teacher.put(`/teacher/assignments/${id}/students/${student.user.id}`, { points: 10, excused: false, rubric: [], feedback: '', seenAt }).expect(409);
    expect(await average(student, group)).toBeNull();
  });

  it('meyar cədvəlində bal cəmdir, maksimumdan çox bal keçmir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group, { rubric: [{ title: 'Məzmun', description: '', points: 6 }, { title: 'Qrammatika', description: '', points: 4 }] });
    await submit(student, id).expect(204);
    expect((await grade(id, student, 0, { rubric: [7, 1] })).status).toBe(400);
    expect((await grade(id, student, 0, { rubric: [5, 2.5] })).status).toBe(204);
    expect((await student.get(`/student/assignments/${id}`)).body).toMatchObject({ maxPoints: 10, submission: { points: 7.5, percent: 75, rubricPoints: [5, 2.5] } });
    const plain = await newWork(group);
    expect((await grade(plain, student, 21)).status).toBe(400);
  });

  it('qaralama şagirdə görünmür, keçmiş tarixlə dərc olunmur, cavabı olan silinmir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group, { published: false, dueAt: iso(-1) });
    await student.get(`/student/assignments/${id}`).expect(404);
    expect((await student.get(`/student/groups/${group}/assignments`)).body).toEqual([]);
    await teacher.put(`/teacher/assignments/${id}`, work({ dueAt: iso(-1) })).expect(400);
    await teacher.put(`/teacher/assignments/${id}`, work()).expect(204);
    await submit(student, id).expect(204);
    await teacher.send('delete', `/teacher/assignments/${id}`).expect(409);
    await teacher.put(`/teacher/assignments/${id}`, work({ published: false })).expect(409);
  });
});

describe('kim nəyi görür', () => {
  it('başqa müəllim, başqa şagird və başqa valideyn 404 alır', async () => {
    const [student, stranger, parent] = await Promise.all([api.signIn('STUDENT'), api.signIn('STUDENT'), api.signIn('PARENT')]);
    const { id: group } = await newGroup([student]);
    const id = await newWork(group);
    await submit(student, id).expect(204);
    await teacher.post(`/teacher/groups/${group}/posts`, { text: 'Sabah dərs var' }).expect(204);
    await teacher.post(`/teacher/groups/${group}/materials`, { title: 'Link', text: '', url: 'https://sehne.test/a', lessonId: null, fileIds: [] }).expect(204);
    const lesson = (await teacher.post(`/teacher/groups/${group}/lessons`, { startsAt: iso(-1), endsAt: iso(-0.9), topic: '', note: '', place: '', link: '', cancelled: false }).expect(201)).body.id;
    const post = (await student.get(`/groups/${group}/feed`).expect(200)).body.items[0].id;
    const material = (await student.get(`/groups/${group}/materials`).expect(200)).body[0].id;
    const grading = { points: 1, excused: false, rubric: [], feedback: '', seenAt: null };
    for (const [method, path, body] of [
      ['get', `/groups/${group}`], ['get', `/groups/${group}/feed`], ['get', `/groups/${group}/lessons`], ['get', `/groups/${group}/materials`], ['post', `/posts/${post}/comments`, { text: 'a' }],
      ['get', `/teacher/groups/${group}/students`], ['get', `/teacher/groups/${group}/journal`], ['get', `/teacher/groups/${group}/journal.xlsx`], ['get', `/teacher/groups/${group}/journal.pdf`], ['get', `/teacher/groups/${group}/policy`], ['put', `/teacher/groups/${group}/policy`, DEFAULT_POLICY],
      ['get', `/teacher/groups/${group}/students/${student.user.id}/grades`], ['delete', `/teacher/groups/${group}/students/${student.user.id}`], ['post', `/teacher/groups/${group}/code`], ['delete', `/teacher/groups/${group}/code`],
      ['post', `/teacher/groups/${group}/posts`, { text: 'a' }], ['put', `/teacher/posts/${post}`, { text: 'a' }], ['delete', `/teacher/posts/${post}`],
      ['get', `/teacher/lessons/${lesson}`], ['put', `/teacher/lessons/${lesson}/attendance`, { marks: [] }], ['delete', `/teacher/materials/${material}`],
      ['get', `/teacher/groups/${group}/assignments`], ['post', `/teacher/groups/${group}/assignments`, work()], ['get', `/teacher/assignments/${id}`], ['put', `/teacher/assignments/${id}`, work()], ['delete', `/teacher/assignments/${id}`],
      ['get', `/teacher/assignments/${id}/students/${student.user.id}`], ['put', `/teacher/assignments/${id}/students/${student.user.id}`, grading], ['put', `/teacher/assignments/${id}/scores`, { scores: [] }],
    ] as const) expect((await outsider.send(method, path, body)).status, `${method} ${path}`).toBe(404);
    for (const path of [`/groups/${group}`, `/groups/${group}/feed`, `/groups/${group}/materials`, `/student/groups/${group}/grades`, `/student/groups/${group}/assignments`, `/student/assignments/${id}`]) expect((await stranger.get(path)).status, path).toBe(404);
    expect((await submit(stranger, id)).status).toBe(404);
    await parent.get(`/parent/children/${student.user.id}`).expect(404);
    await parent.get(`/parent/children/${student.user.id}/groups/${group}`).expect(404);
    await student.get(`/teacher/groups/${group}/journal`).expect(403);
  });

  it('şagird başqasının adını və balını görmür, qrup ortalaması 5 qiymətli şagirddən sonra açılır', async () => {
    const students = await Promise.all(Array.from({ length: 5 }, () => api.signIn('STUDENT')));
    const { id: group } = await newGroup(students);
    const exam = await newWork(group, { category: 'EXAM', online: false, maxPoints: 100, dueAt: iso(-1) });
    const score = (item: Client, points: number) => ({ studentId: item.user.id, points, excused: false });
    await teacher.put(`/teacher/assignments/${exam}/scores`, { scores: students.slice(0, 4).map((item) => score(item, 50)) }).expect(204);
    const first = students[0]!;
    expect((await first.get(`/student/groups/${group}/grades`)).body.groupAverage).toBeNull();
    await teacher.put(`/teacher/assignments/${exam}/scores`, { scores: [score(students[4]!, 100)] }).expect(204);
    const report = await first.get(`/student/groups/${group}/grades`).expect(200);
    expect(report.body).toMatchObject({ average: 50, groupAverage: 60 });
    for (const path of [`/student/groups/${group}/grades`, `/groups/${group}`, `/groups/${group}/lessons`, '/student']) {
      const text = (await first.get(path)).text;
      for (const other of students.slice(1)) expect(text).not.toContain(other.user.id);
    }
  });

  it('kurs meneceri jurnala baxır, amma qiymət yaza bilmir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group);
    await manager.get(`/admin/groups/${group}/journal`).expect(200);
    await manager.get(`/admin/groups/${group}/students/${student.user.id}/grades`).expect(200);
    await manager.put(`/teacher/assignments/${id}/scores`, { scores: [] }).expect(403);
  });
});

describe('fayllar', () => {
  it('şəxsi fayl yalnız üzvə, 5 dəqiqəlik imzalı linklə açılır', async () => {
    const [student, mate] = await Promise.all([api.signIn('STUDENT'), api.signIn('STUDENT')]);
    const { id: group } = await newGroup([student, mate]);
    const id = await newWork(group);
    const photo = await sharp({ create: { width: 60, height: 30, channels: 3, background: '#fff' } }).withExif({ IFD0: { Make: 'GizliTelefon' } }).jpeg().toBuffer();
    const file = await upload(student, 'dəftər vərəqi.PNG', photo).expect(201);
    expect(file.body).toMatchObject({ name: 'dəftər vərəqi.jpg', kind: 'image' });
    await mate.get(`/course-files/${file.body.id}/link`).expect(404);
    // Başqasının faylını öz işinə qoşmaq olmur
    await submit(mate, id, { fileIds: [file.body.id] }).expect(409);
    await submit(student, id, { text: '', fileIds: [file.body.id] }).expect(204);
    await mate.get(`/course-files/${file.body.id}/link`).expect(404);
    await outsider.get(`/course-files/${file.body.id}/link`).expect(404);
    const { url } = (await teacher.get(`/course-files/${file.body.id}/link`).expect(200)).body;
    const path = url.replace('/api/v1', '');
    const opened = await api.client().get(path).expect(200);
    expect(opened.headers['content-type']).toBe('image/jpeg');
    expect((opened.body as Buffer).includes('GizliTelefon')).toBe(false);
    await api.client().get(`${path}x`).expect(404);
    const [fileId, , signature] = path.split('/').at(-1)!.split('.');
    await api.client().get(`/course-files/open/${fileId}.9999999999.${signature}`).expect(404);

    // Müəllimin qeydi yalnız iş yoxlanandan sonra görünür
    await teacher.put(`/teacher/course-files/${file.body.id}/notes`, { notes: [{ text: 'Vergül çatmır', x: 20, y: 40, page: null }] }).expect(204);
    await outsider.put(`/teacher/course-files/${file.body.id}/notes`, { notes: [] }).expect(404);
    expect((await student.get(`/student/assignments/${id}`)).body.submission.files[0].notes).toEqual([]);
    await (await grade(id, student, 10)).status;
    expect((await student.get(`/student/assignments/${id}`)).body.submission.files[0].notes).toHaveLength(1);
  });

  it('tip məzmuna görə yoxlanır, boşda qalan fayl silinir', async () => {
    const student = await api.signIn('STUDENT');
    await upload(student, 'ev.pdf', Buffer.from('<script>alert(1)</script>')).expect(400);
    await upload(student, 'ev.docx', Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.from('word/document.xml word/vbaProject.bin')])).expect(400);
    await upload(manager, 'ev.pdf', Buffer.from('%PDF-1.7')).expect(403);
    const { id } = (await upload(student, 'ev.txt', Buffer.from('%PDF-1.7')).expect(201)).body;
    const files = api.app.get(CourseFilesService);
    await files.sweep();
    expect(await api.prisma.courseFile.count({ where: { id } })).toBe(1);
    await api.prisma.courseFile.update({ where: { id }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });
    await files.sweep();
    expect(await api.prisma.courseFile.count({ where: { id } })).toBe(0);
  });
});

describe('qrup və cədvəl', () => {
  it('cədvəl dəyişəndə keçmiş və müəllimin toxunduğu dərslər qalır', async () => {
    const weekday = new Date(Date.now() + 2 * DAY + 4 * 3_600_000).getUTCDay() || 7;
    const rule = { weekday, start: '10:00', end: '11:00', place: 'Otaq 1', link: '' };
    const { id: group } = await newGroup([], { startsOn: day(0), endsOn: day(30), schedule: [rule] });
    const lessons = (await teacher.get(`/groups/${group}/lessons`).expect(200)).body;
    expect(lessons.length).toBeGreaterThanOrEqual(4);
    const { id, ...first } = lessons[0];
    await teacher.put(`/teacher/lessons/${id}/attendance`, { marks: [] }).expect(409);
    // Mövzu yazılır və dərs bir gün sonraya köçürülür
    const moved = { ...first, topic: 'Giriş', startsAt: new Date(Date.parse(first.startsAt) + DAY).toISOString(), endsAt: new Date(Date.parse(first.endsAt) + DAY).toISOString() };
    await teacher.put(`/teacher/lessons/${id}`, moved).expect(204);
    const same = await manager.put(`/admin/groups/${group}`, groupInput({ startsOn: day(0), endsOn: day(30), schedule: [rule] })).expect(200);
    expect(same.body.kept).toBe(0);
    expect((await teacher.get(`/groups/${group}/lessons`)).body).toHaveLength(lessons.length);
    const next = await manager.put(`/admin/groups/${group}`, groupInput({ startsOn: day(0), endsOn: day(30), schedule: [{ ...rule, start: '12:00', end: '13:00' }] })).expect(200);
    expect(next.body.kept).toBe(1);
    const after = (await teacher.get(`/groups/${group}/lessons`)).body as { topic: string; startsAt: string }[];
    expect(after.filter((lesson) => lesson.topic === 'Giriş')).toHaveLength(1);
    expect(after.filter((lesson) => !lesson.topic).every((lesson) => lesson.startsAt.includes('T08:00'))).toBe(true);
  });

  it('eyni saata iki dərs və müəllim olmayan şəxs qəbul olunmur', async () => {
    const student = await api.signIn('STUDENT');
    const { id, courseId } = await newGroup([student]);
    const rule = { weekday: 1, start: '10:00', end: '11:00', place: '', link: '' };
    expect((await manager.post(`/admin/courses/${courseId}/groups`, groupInput({ schedule: [rule, { ...rule, start: '10:30', end: '12:00' }] })).expect(400)).body.fields).toHaveProperty(['schedule.1.start']);
    await manager.put(`/admin/groups/${id}`, groupInput({ teacherIds: [student.user.id] })).expect(400);
    await manager.post(`/admin/groups/${id}/students`, { studentIds: [teacher.user.id] }).expect(400);
  });

  it('arxiv qrupda yalnız baxmaq olur', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const id = await newWork(group);
    await manager.put(`/admin/groups/${group}`, groupInput({ archived: true })).expect(200);
    await submit(student, id).expect(409);
    await teacher.post(`/teacher/groups/${group}/posts`, { text: 'a' }).expect(409);
    await teacher.get(`/teacher/groups/${group}/journal`).expect(200);
    await student.get(`/student/groups/${group}/grades`).expect(200);
  });

  it('şagird yalnız öz şərhini silir, müəllim hamınınkını', async () => {
    const [a, b] = await Promise.all([api.signIn('STUDENT'), api.signIn('STUDENT')]);
    const { id: group } = await newGroup([a, b]);
    await teacher.post(`/teacher/groups/${group}/posts`, { text: 'Elan' }).expect(204);
    const feed = async (client: Client) => (await client.get(`/groups/${group}/feed`).expect(200)).body.items[0];
    await a.post(`/posts/${(await feed(a)).id}/comments`, { text: 'Sual' }).expect(204);
    const [comment] = (await feed(b)).comments;
    expect(comment.removable).toBe(false);
    await b.send('delete', `/comments/${comment.id}`).expect(403);
    await teacher.send('delete', `/comments/${comment.id}`).expect(204);
    expect((await feed(a)).comments).toEqual([]);
  });

  it('jurnal Excel və PDF kimi yüklənir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    await newWork(group);
    const get = (kind: string) => teacher.get(`/teacher/groups/${group}/journal.${kind}`).buffer(true).parse((response, done) => { const chunks: Buffer[] = []; response.on('data', (chunk: Buffer) => chunks.push(chunk)); response.on('end', () => done(null, Buffer.concat(chunks))); }).expect(200);
    const [xlsx, pdf] = [await get('xlsx'), await get('pdf')];
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect(xlsx.headers['content-disposition']).toContain('jurnal-b1-axsam.xlsx');
  });
});

describe('sinif kodu', () => {
  const code = async (group: string) => (await teacher.post(`/teacher/groups/${group}/code`).expect(201)).body.joinCode as string;

  it('girmiş şagird kodla qoşulur, köhnə və bağlanan kod işləmir', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup();
    const old = await code(group);
    const now = await code(group);
    await student.post('/student/join', { code: old }).expect(404);
    expect((await student.post('/student/join', { code: ` ${now.slice(0, 4).toLowerCase()}-${now.slice(4)} ` }).expect(201)).body).toEqual({ id: group });
    await student.post('/student/join', { code: now }).expect(201);
    expect((await teacher.get(`/teacher/groups/${group}/students`)).body).toHaveLength(1);
    expect((await student.get(`/groups/${group}`)).body.joinCode).toBeNull();
    await teacher.send('delete', `/teacher/groups/${group}/code`).expect(204);
    await (await api.signIn('STUDENT')).post('/student/join', { code: now }).expect(404);
  });

  it('hesabı olmayan şagirdə yalnız şagird hesabı yaranır, mövcud hesab öz-özünə qoşulmur', async () => {
    const { id: group } = await newGroup();
    const joinCode = await code(group);
    const email = `yeni-${process.pid}@sehne.test`;
    await api.client().post('/join', { code: joinCode, name: 'Yeni Şagird', email, roles: ['ADMIN'] }).expect(204);
    const user = await api.prisma.user.findUniqueOrThrow({ where: { email }, include: { roles: true } });
    expect(user.roles.map((role) => role.roleKey)).toEqual(['STUDENT']);
    expect((await teacher.get(`/teacher/groups/${group}/students`)).body).toMatchObject([{ id: user.id, invited: true }]);
    const mail = api.mails.findLast((item) => item.email === email)!;
    await api.client().post('/auth/password/set', { token: mail.token, password: 'uzun-ve-yeni-sifre' }).expect((response) => expect(response.status).toBeLessThan(300));
    const http = api.client();
    await http.login(email, 'uzun-ve-yeni-sifre').expect(200);
    await http.get(`/groups/${group}`).expect(200);

    const existing = await api.createUser('STUDENT');
    await api.client().post('/join', { code: joinCode, name: 'Başqası', email: existing.email }).expect(204);
    expect(await api.prisma.enrollment.count({ where: { groupId: group, studentId: existing.id } })).toBe(0);
    expect(api.letters.some((letter) => letter.to === existing.email)).toBe(true);
    await api.client().post('/join', { code: 'AAAAAAAA', name: 'Kimsə', email: 'kimse@sehne.test' }).expect(404);
    expect(await api.prisma.user.count({ where: { email: 'kimse@sehne.test' } })).toBe(0);
  });

  it('çıxan şagird qrupu görmür, qayıdanda köhnə qiyməti qalır və buraxdığı iş 0 olmur', async () => {
    const student = await api.signIn('STUDENT');
    const { id: group } = await newGroup([student]);
    const exam = await newWork(group, { category: 'EXAM', online: false, maxPoints: 100, dueAt: iso(-10) });
    await teacher.put(`/teacher/assignments/${exam}/scores`, { scores: [{ studentId: student.user.id, points: 70, excused: false }] }).expect(204);
    const missed = await newWork(group);
    await teacher.send('delete', `/teacher/groups/${group}/students/${student.user.id}`).expect(204);
    await student.get(`/groups/${group}`).expect(404);
    await student.get(`/student/assignments/${missed}`).expect(404);
    await past(missed);
    await student.post('/student/join', { code: await code(group) }).expect(201);
    expect(await average(student, group)).toBe(70);
  });
});

it('olmayan qrup və iş 404 verir', async () => {
  await teacher.get(`/teacher/groups/${NOBODY}/journal`).expect(404);
  await teacher.get(`/teacher/assignments/${NOBODY}`).expect(404);
});
