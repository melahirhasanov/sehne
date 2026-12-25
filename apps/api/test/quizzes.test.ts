import { type AnswerValue, DEFAULT_POLICY, type GradePolicy, type QuestionAnswer, type QuestionInput, type quizInputSchema, type QuizPaper, type RunningAttempt } from '@sehne/shared';
import { readSheet } from 'read-excel-file/node';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import writeExcelFile from 'write-excel-file/node';
import type { z } from 'zod';
import { CourseFilesService } from '../src/courses/course-files.service.js';
import { QuizCore } from '../src/courses/quiz-core.service.js';
import { startApp } from './harness.js';

type QuizInput = z.input<typeof quizInputSchema>;
type App = Awaited<ReturnType<typeof startApp>>;
type Client = Awaited<ReturnType<App['signIn']>>;
const MINUTE = 60_000;
const at = (minutes: number) => new Date(Date.now() + minutes * MINUTE).toISOString();
const p = (letter: string) => letter.repeat(8);
const option = (letter: string) => ({ id: p(letter), text: `variant ${letter}` });
const SINGLE: QuestionAnswer = { type: 'SINGLE', options: [option('a'), option('b'), option('c')], correct: p('b') };
const ask = (text: string, answer: QuestionAnswer = SINGLE, extra: Partial<QuestionInput> = {}): QuestionInput => ({ text, fileId: null, topic: 'Zamanlar', difficulty: 'EASY', tags: ['a2'], explanation: 'cox-gizli-izah', answer, ...extra });
const paperOf = (...questions: QuestionInput[]): QuizPaper => ({ questions: questions.map((question) => ({ points: 1, question })), pools: [] });
const quizInput = (extra: Partial<QuizInput> = {}): QuizInput => ({ title: 'Quiz', text: '', mode: 'FREE', opensAt: null, dueAt: at(600), minutes: null, attempts: 1, shuffleQuestions: false, shuffleOptions: false, proctor: false, teams: 0, goal: 50, seconds: null, paper: paperOf(ask('Birinci'), ask('İkinci')), published: true, ...extra });
const exam = (extra: Partial<QuizInput> = {}) => quizInput({ mode: 'EXAM', opensAt: at(-10), dueAt: at(120), minutes: 30, proctor: true, ...extra });

let api: App;
let manager: Client;
let teacher: Client;
let outsider: Client;
beforeAll(async () => {
  api = await startApp();
  [manager, teacher, outsider] = await Promise.all([api.signIn('COURSE_MANAGER'), api.signIn('TEACHER'), api.signIn('TEACHER')]);
});
afterAll(() => api.app.close());

const policy: GradePolicy = { ...DEFAULT_POLICY, weights: { QUIZ: 50, EXAM: 50, ASSIGNMENT: 0, ATTENDANCE: 0 } };
async function newGroup(...students: Client[]): Promise<string> {
  const course = await manager.post('/admin/courses', { name: 'İngilis dili', description: '', archived: false }).expect(201);
  const day = (days: number) => at(days * 1440).slice(0, 10);
  const { body } = await manager.post(`/admin/courses/${course.body.id}/groups`, { name: 'B1', startsOn: day(-60), endsOn: day(60), teacherIds: [teacher.user.id], schedule: [], policy, archived: false }).expect(201);
  if (students.length) await api.prisma.enrollment.createMany({ data: students.map((student) => ({ groupId: body.id as string, studentId: student.user.id, joinedAt: new Date(at(-1440)) })) });
  return body.id as string;
}
const students = (count: number) => Promise.all(Array.from({ length: count }, () => api.signIn('STUDENT')));
const newQuiz = async (group: string, input: QuizInput) => (await teacher.post(`/teacher/groups/${group}/quizzes`, input).expect(201)).body.id as string;
const start = async (student: Client, quiz: string) => (await student.post(`/student/quizzes/${quiz}/attempts`).expect(201)).body.id as string;
const view = async (student: Client, attempt: string) => (await student.get(`/student/attempts/${attempt}`).expect(200)).body as RunningAttempt;
const save = (student: Client, attempt: string, questionId: string, value: AnswerValue) => student.put(`/student/attempts/${attempt}/answers`, { answers: [{ questionId, value }] });
const rowOf = async (quiz: string, student: Client) => (await teacher.get(`/teacher/quizzes/${quiz}`).expect(200)).body.rows.find((row: { id: string }) => row.id === student.user.id);
const cell = async (group: string, quiz: string, student: Client) => (await teacher.get(`/teacher/groups/${group}/journal`).expect(200)).body.rows.find((row: { student: { id: string } }) => row.student.id === student.user.id).works[quiz];
/** Vaxtı gözləmək əvəzinə cəhdin son anını keçmişə çəkir. */
const expire = (attempt: string, msAgo = 60_000) => api.prisma.attempt.update({ where: { id: attempt }, data: { deadlineAt: new Date(Date.now() - msAgo) } });

describe('sual bankı', () => {
  it('müəllim yazır, süzür, dəyişir və silir, başqa müəllim görmür', async () => {
    const own = await api.signIn('TEACHER');
    const { body } = await own.post('/teacher/bank', ask('Present Perfect nədir?', { type: 'OPEN' }, { difficulty: 'HARD', tags: ['esse', 'esse'] })).expect(201);
    await own.post('/teacher/bank', ask('Şəhər hansıdır?', SINGLE, { topic: 'Coğrafiya' })).expect(201);
    const list = async (query: string) => (await own.get(`/teacher/bank?${query}`).expect(200)).body;
    expect(await list('')).toMatchObject({ total: 2, topics: ['Coğrafiya', 'Zamanlar'], tags: ['a2', 'esse'] });
    expect((await list('q=seher')).items).toMatchObject([{ topic: 'Coğrafiya' }]);
    expect((await list('type=OPEN&difficulty=HARD&tag=esse&topic=Zamanlar')).total).toBe(1);
    await own.put(`/teacher/bank/${body.id}`, ask('Dəyişdi')).expect(204);
    expect((await own.get(`/teacher/bank/${body.id}`)).body).toMatchObject({ text: 'Dəyişdi', answer: { type: 'SINGLE' } });
    await outsider.get(`/teacher/bank/${body.id}`).expect(404);
    await outsider.put(`/teacher/bank/${body.id}`, ask('x')).expect(404);
    await outsider.send('delete', `/teacher/bank/${body.id}`).expect(404);
    expect((await outsider.get('/teacher/bank')).body.total).toBe(0);
    await own.send('delete', `/teacher/bank/${body.id}`).expect(204);
    await own.post('/teacher/bank', ask('Yarımçıq', { ...SINGLE, correct: '' } as QuestionAnswer)).expect(400);
  });

  it('şablonu yükləyib olduğu kimi geri vermək olur, səhv sətir varsa heç nə əlavə olunmur', async () => {
    const own = await api.signIn('TEACHER');
    const { body } = await own.get('/teacher/bank/template.xlsx').buffer(true).parse((response, done) => { const parts: Buffer[] = []; response.on('data', (part: Buffer) => parts.push(part)); response.on('end', () => done(null, Buffer.concat(parts))); }).expect(200);
    const upload = (file: Buffer) => own.send('post', '/teacher/bank/import').attach('file', file, 'suallar.xlsx');
    expect((await upload(body as Buffer).expect(200)).body).toEqual({ added: 11, errors: [] });
    const items = (await own.get('/teacher/bank?size=50')).body.items as QuestionInput[];
    expect(items.find((item) => item.answer.type === 'HIGHLIGHT')?.answer).toMatchObject({ passage: 'She go to school.', correct: [1] });
    expect(items.find((item) => item.answer.type === 'MULTI')?.answer).toMatchObject({ options: [{ text: 'run' }, { text: 'table' }, { text: 'write' }] });
    const [head] = await readSheet(body as Buffer);
    const sheet = (rows: string[][]) => writeExcelFile([(head as string[]), ...rows].map((row) => row.map((value) => ({ value, type: String }))), { sheet: 'S' }).toBuffer();
    const broken = await upload(await sheet([['Qısa cavab', 'Yaxşı sual', '', '', '', 'cavab', ''], ['Tək seçim', 'Pis sual', '', '', '', '7', '', 'a', 'b'], ['Naməlum', 'x', '', '', '', '', '']])).expect(200);
    expect(broken.body).toMatchObject({ added: 0, errors: [{ row: 3 }, { row: 4 }] });
    expect((await own.get('/teacher/bank')).body.total).toBe(11);
    await upload(Buffer.from('excel deyil')).expect(400);
  });
});

describe('imtahan', () => {
  it('internet kəsilib qayıdanda cavablar qalır, brauzerə düzgün cavab getmir', async () => {
    const [student, stranger] = await students(2);
    const group = await newGroup(student!);
    const quiz = await newQuiz(group, exam({ paper: paperOf(ask('Birinci'), ask('Mətn', { type: 'GAP', source: 'I [gizlicavab] here' }), ask('Yaz', { type: 'OPEN' })) }));
    await stranger!.get(`/student/quizzes/${quiz}`).expect(404);
    await stranger!.post(`/student/quizzes/${quiz}/attempts`).expect(404);
    expect((await student!.get(`/student/quizzes/${quiz}`)).body).toMatchObject({ canStart: true, left: 1, minutes: 30, proctor: true, count: 3 });
    const attempt = await start(student!, quiz);
    // İki dəfə basmaq ikinci cəhd açmır
    expect(await start(student!, quiz)).toBe(attempt);
    const first = await view(student!, attempt);
    expect(first.remaining).toBeGreaterThan(29 * MINUTE);
    expect(first.remaining).toBeLessThanOrEqual(30 * MINUTE);
    await save(student!, attempt, first.questions[0]!.id, p('b')).expect(204);
    await save(student!, attempt, first.questions[1]!.id, { 0: 'gizlicavab' }).expect(204);
    await save(student!, attempt, first.questions[2]!.id, 'Yarımçıq m').expect(204);
    await save(student!, attempt, first.questions[2]!.id, 'Tam mətn').expect(204);

    const again = await view(student!, attempt);
    expect(again.answers).toEqual({ [first.questions[0]!.id]: p('b'), [first.questions[1]!.id]: { 0: 'gizlicavab' }, [first.questions[2]!.id]: 'Tam mətn' });
    const seen = JSON.stringify([first, (await student!.get(`/student/quizzes/${quiz}`)).body, (await student!.get('/student')).body, (await student!.get(`/student/assignments/${quiz}`)).body]);
    for (const secret of ['correct', 'cox-gizli-izah', 'gizlicavab', 'accept', 'solution']) expect(seen).not.toContain(secret);
    expect(first.questions[1]!.parts).toEqual(['I ', ' here']);

    await stranger!.get(`/student/attempts/${attempt}`).expect(404);
    await save(stranger!, attempt, first.questions[0]!.id, p('a')).expect(404);
    await save(student!, attempt, first.questions[0]!.id, p('z')).expect(400);
    await outsider.get(`/teacher/attempts/${attempt}`).expect(404);

    await student!.post(`/student/attempts/${attempt}/submit`).expect(204);
    await student!.post(`/student/attempts/${attempt}/submit`).expect(204);
    await save(student!, attempt, first.questions[0]!.id, p('a')).expect(409);
    await student!.post(`/student/quizzes/${quiz}/attempts`).expect(409);
    // Bitirəndən sonra da, hamı bitirməyibsə, düzgün cavab gəlmir
    await teacher.put(`/teacher/quizzes/${quiz}/review`, { review: true }).expect(204);
    const result = (await student!.get(`/student/attempts/${attempt}`)).body;
    expect(result).toMatchObject({ state: 'finished', points: null, answers: null });
    expect(JSON.stringify(result)).not.toContain('gizlicavab');
  });

  it('vaxt bitəndə iş özü təhvil verilir və balı yazılır', async () => {
    const [one, two, idle] = await students(3);
    const group = await newGroup(one!, two!, idle!);
    const quiz = await newQuiz(group, exam());
    const [first, second] = [await start(one!, quiz), await start(two!, quiz)];
    const { questions } = await view(one!, first);
    await save(one!, first, questions[0]!.id, p('b')).expect(204);
    // Son anda göndərilən cavab yolda itmir
    await expire(first, 2000);
    await save(one!, first, questions[1]!.id, p('a')).expect(204);
    await expire(first);
    await expire(second);
    await save(one!, first, questions[1]!.id, p('b')).expect(409);
    expect((await one!.get(`/student/attempts/${first}`)).body).toMatchObject({ state: 'finished', auto: true, points: 1 });
    // Səhifəni bağlayanın işini fon işi təhvil verir
    await api.app.get(QuizCore).sweep();
    const closed = await api.prisma.attempt.findUniqueOrThrow({ where: { id: second } });
    expect(closed).toMatchObject({ auto: true, points: 0 });
    expect(closed.submittedAt).toEqual(closed.deadlineAt);
    expect(await cell(group, quiz, one!)).toMatchObject({ state: 'graded', percent: 50 });
    expect(await cell(group, quiz, idle!)).toMatchObject({ state: 'open' });
    await api.prisma.assignment.update({ where: { id: quiz }, data: { dueAt: new Date(Date.now() - 1000) } });
    expect(await cell(group, quiz, idle!)).toMatchObject({ state: 'missing' });
    // Hamı bitirib və müəllim açıb: indi izah görünür
    expect((await one!.get(`/student/attempts/${first}`)).body.answers).toBeNull();
    await teacher.put(`/teacher/quizzes/${quiz}/review`, { review: true }).expect(204);
    expect((await one!.get(`/student/attempts/${first}`)).body.answers).toMatchObject([{ points: 1, solution: { explanation: 'cox-gizli-izah' } }, { points: 0 }]);
    expect((await teacher.get(`/teacher/quizzes/${quiz}/analysis`)).body).toMatchObject({ attempts: 2, topics: [{ topic: 'Zamanlar', percent: 25 }] });
  });

  it('başlamamış imtahan açılmır, son tarix müddətdən üstündür', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const later = await newQuiz(group, exam({ opensAt: at(30) }));
    expect((await student!.get(`/student/quizzes/${later}`)).body).toMatchObject({ canStart: false, reason: 'Hələ başlamayıb' });
    await student!.post(`/student/quizzes/${later}/attempts`).expect(409);
    const short = await newQuiz(group, exam({ dueAt: at(5) }));
    expect((await view(student!, await start(student!, short))).remaining).toBeLessThanOrEqual(5 * MINUTE);
    const draft = await newQuiz(group, exam({ published: false }));
    await student!.get(`/student/quizzes/${draft}`).expect(404);
    await teacher.post(`/teacher/groups/${group}/quizzes`, exam({ opensAt: at(-20), dueAt: at(-5) })).expect(400);
  });

  it('bir şagirdə əlavə vaxt, cəhd və ayrıca tarix', async () => {
    const [student, other] = await students(2);
    const group = await newGroup(student!, other!);
    const quiz = await newQuiz(group, exam());
    const attempt = await start(student!, quiz);
    const extra = (body: object) => teacher.put(`/teacher/quizzes/${quiz}/students/${student!.user.id}`, { extraMinutes: 0, extraAttempts: 0, until: null, excused: false, ...body });
    await extra({ extraMinutes: 15 }).expect(204);
    expect((await view(student!, attempt)).remaining).toBeGreaterThan(44 * MINUTE);
    const { questions } = await view(student!, attempt);
    await student!.post(`/student/attempts/${attempt}/submit`).expect(204);
    await student!.post(`/student/quizzes/${quiz}/attempts`).expect(409);
    await extra({ extraAttempts: 1, until: at(300) }).expect(204);
    // Hamının vaxtı bitir, bu şagirdinki yox
    await api.prisma.assignment.update({ where: { id: quiz }, data: { dueAt: new Date(Date.now() - 1000) } });
    await other!.post(`/student/quizzes/${quiz}/attempts`).expect(409);
    const second = await start(student!, quiz);
    await save(student!, second, questions[0]!.id, p('b')).expect(204);
    await student!.post(`/student/attempts/${second}/submit`).expect(204);
    // Ən yaxşı cəhd sayılır
    expect(await rowOf(quiz, student!)).toMatchObject({ points: 1, percent: 50, extra: { extraAttempts: 1 }, attempts: [{ points: 0 }, { points: 1 }] });
    await extra({ extraAttempts: 1, until: at(300), excused: true }).expect(204);
    expect(await cell(group, quiz, student!)).toMatchObject({ state: 'excused' });
    await extra({ extraAttempts: 1, until: at(300) }).expect(204);
    expect(await cell(group, quiz, student!)).toMatchObject({ state: 'graded', percent: 50 });
    expect(await api.prisma.auditLog.count({ where: { action: 'quiz.student_changed', targetId: student!.user.id } })).toBe(4);
    await outsider.put(`/teacher/quizzes/${quiz}/students/${student!.user.id}`, { extraMinutes: 5, extraAttempts: 0, until: null, excused: false }).expect(404);
    await teacher.put(`/teacher/quizzes/${quiz}/students/${outsider.user.id}`, { extraMinutes: 5, extraAttempts: 0, until: null, excused: false }).expect(404);
  });

  it('nəzarət jurnalı: siqnal yalnız müəllimə görünür, bala toxunmur', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const quiz = await newQuiz(group, exam());
    const attempt = await start(student!, quiz);
    for (const kind of ['TAB_HIDDEN', 'COPY', 'TAB_HIDDEN']) await student!.post(`/student/attempts/${attempt}/events`, { kind }).expect(204);
    await student!.post(`/student/attempts/${attempt}/events`, { kind: 'SECOND_DEVICE' }).expect(400);
    const phone = api.client();
    await phone.login(student!.user.email).expect(200);
    await phone.get(`/student/attempts/${attempt}`).expect(200);
    await student!.get(`/student/attempts/${attempt}`).expect(200);
    const { events } = (await teacher.get(`/teacher/attempts/${attempt}`)).body;
    expect(events.map((event: { kind: string }) => event.kind)).toEqual(['TAB_HIDDEN', 'COPY', 'TAB_HIDDEN', 'SECOND_DEVICE']);
    expect((await rowOf(quiz, student!)).attempts).toMatchObject([{ signals: 4 }]);
    expect(JSON.stringify((await student!.get(`/student/attempts/${attempt}`)).body)).not.toContain('TAB_HIDDEN');
    const free = await start(student!, await newQuiz(group, quizInput()));
    await student!.post(`/student/attempts/${free}/events`, { kind: 'COPY' }).expect(204);
    expect(await api.prisma.proctorEvent.count({ where: { attemptId: free } })).toBe(0);
  });

  it('hovuzdan hər şagirdə təsadüfi suallar düşür və sıra yadda qalır', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const pool = Array.from({ length: 30 }, (_, index) => ask(`Hovuz ${index}`));
    const quiz = await newQuiz(group, exam({ attempts: 2, shuffleQuestions: true, shuffleOptions: true, paper: { questions: [{ points: 2, question: ask('Hamıya') }], pools: [{ name: 'Asan', take: 10, points: 0.5, questions: pool }] } }));
    const attempt = await start(student!, quiz);
    const first = await view(student!, attempt);
    expect(first.quiz).toMatchObject({ count: 11, maxPoints: 7 });
    expect(new Set(first.questions.map((item) => item.id)).size).toBe(11);
    expect(first.questions.filter((item) => item.text === 'Hamıya')).toHaveLength(1);
    expect((await view(student!, attempt)).questions).toEqual(first.questions);
    const outside = (await teacher.get(`/teacher/quizzes/${quiz}`)).body.questions.find((item: { id: string }) => !first.questions.some((own) => own.id === item.id));
    await save(student!, attempt, outside.id, p('b')).expect(404);
    await student!.post(`/student/attempts/${attempt}/submit`).expect(204);
    const second = await view(student!, await start(student!, quiz));
    expect(second.questions.map((item) => item.text)).not.toEqual(first.questions.map((item) => item.text));
  });

  it('açıq cavabı müəllim yoxlayır, bal jurnala və əməliyyat jurnalına düşür', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const quiz = await newQuiz(group, quizInput({ paper: { questions: [{ points: 1, question: ask('Seç') }, { points: 4, question: ask('Yaz', { type: 'OPEN' }) }], pools: [] } }));
    const attempt = await start(student!, quiz);
    const [choice, essay] = (await view(student!, attempt)).questions;
    await save(student!, attempt, choice!.id, p('b')).expect(204);
    await save(student!, attempt, essay!.id, 'Mənim mətnim').expect(204);
    const grade = (points: number, feedback = '') => teacher.put(`/teacher/attempts/${attempt}/grades`, { grades: [{ questionId: essay!.id, points, feedback }] });
    await grade(3).expect(409);
    await student!.post(`/student/attempts/${attempt}/submit`).expect(204);
    expect(await cell(group, quiz, student!)).toMatchObject({ state: 'pending' });
    expect((await teacher.get('/teacher')).body.toCheck).toContainEqual(expect.objectContaining({ id: quiz, pending: 1, quiz: 'FREE' }));
    await grade(5).expect(400);
    await grade(3, 'Yaxşıdır').expect(204);
    expect(await cell(group, quiz, student!)).toMatchObject({ state: 'graded', percent: 80 });
    expect((await student!.get(`/student/attempts/${attempt}`)).body).toMatchObject({ points: 4, answers: null, feedback: [{ text: 'Yaz', feedback: 'Yaxşıdır' }] });
    await grade(4).expect(204);
    expect(await api.prisma.auditLog.findMany({ where: { action: 'grade.changed', targetId: student!.user.id }, orderBy: { id: 'asc' } })).toMatchObject([{ after: { grade: '4 / 5' } }, { before: { grade: '4 / 5' }, after: { grade: '5 / 5' } }]);
    // Quizin balı tapşırıq yolu ilə yazılmır və silinmir
    const path = `/teacher/assignments/${quiz}`;
    await teacher.put(`${path}/students/${student!.user.id}`, { excused: false, points: 1, rubric: [], feedback: '', seenAt: null }).expect(409);
    await teacher.send('delete', path).expect(409);
    await student!.put(`/student/assignments/${quiz}/submission`, { text: 'x', url: '', fileIds: [] }).expect(409);
  });

  it('başlanandan sonra suallar dəyişmir, vaxt isə uzanır', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const quiz = await newQuiz(group, exam());
    await teacher.put(`/teacher/quizzes/${quiz}`, exam({ paper: paperOf(ask('Yeni')) })).expect(204);
    const attempt = await start(student!, quiz);
    expect((await view(student!, attempt)).questions).toMatchObject([{ text: 'Yeni' }]);
    await teacher.put(`/teacher/quizzes/${quiz}`, exam()).expect(409);
    await teacher.put(`/teacher/quizzes/${quiz}`, exam({ paper: null, published: false })).expect(409);
    await teacher.put(`/teacher/quizzes/${quiz}`, exam({ paper: null, minutes: 60 })).expect(204);
    expect((await view(student!, attempt)).remaining).toBeGreaterThan(59 * MINUTE);
    await outsider.put(`/teacher/quizzes/${quiz}`, exam({ paper: null })).expect(404);
  });

  it('sualın şəklini yalnız imtahana başlayan görür, işlənən fayl silinmir', async () => {
    const [student, other] = await students(2);
    const group = await newGroup(student!, other!);
    const image = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#a33' } }).png().toBuffer();
    const upload = async (client: Client, body: Buffer, name: string) => (await client.send('post', '/course-files').attach('file', body, name).expect(201)).body.id as string;
    const fileId = await upload(teacher, image, 'xerite.png');
    const quiz = await newQuiz(group, exam({ paper: paperOf(ask('Göstər', { type: 'HOTSPOT', area: { x: 10, y: 10, w: 20, h: 20 } }, { fileId }), ask('Danış', { type: 'AUDIO' })) }));
    await student!.get(`/course-files/${fileId}/link`).expect(404);
    const attempt = await start(student!, quiz);
    await student!.get(`/course-files/${fileId}/link`).expect(200);
    await other!.get(`/course-files/${fileId}/link`).expect(404);
    const [spot, talk] = (await view(student!, attempt)).questions;
    await save(student!, attempt, spot!.id, { x: 15, y: 15 }).expect(204);
    const voice = await upload(student!, Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200)]), 'cavab.webm');
    await save(student!, attempt, talk!.id, fileId).expect(409);
    await save(student!, attempt, talk!.id, voice).expect(204);
    await api.prisma.courseFile.updateMany({ where: { id: { in: [voice, fileId] } }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    await api.app.get(CourseFilesService).sweep();
    await teacher.get(`/course-files/${voice}/link`).expect(200);
    await outsider.get(`/course-files/${voice}/link`).expect(404);
    await other!.get(`/course-files/${voice}/link`).expect(404);
    expect((await view(student!, attempt)).files).toMatchObject({ [talk!.id]: { kind: 'webm' } });
    // Başqasının faylı ilə sual yaratmaq olmur
    await outsider.post('/teacher/bank', ask('Oğurluq', SINGLE, { fileId })).expect(409);
  });
});

describe('canlı quiz və komanda çağırışı', () => {
  const live = (extra: Partial<QuizInput> = {}) => quizInput({ mode: 'LIVE', teams: 2, goal: 50, paper: paperOf(ask('Bir'), ask('İki'), ask('Üç')), ...extra });
  it('sualı müəllim açır, ortaq məqsəd dolur, verilməyən sual sayılmır', async () => {
    const [a, b, absent] = await students(3);
    const group = await newGroup(a!, b!, absent!);
    const quiz = await newQuiz(group, live());
    const act = (action: string, seen: number | null) => teacher.post(`/teacher/quizzes/${quiz}/live`, { action, seen });
    const board = async () => (await teacher.get(`/teacher/quizzes/${quiz}/live`).expect(200)).body;
    const screen = async (student: Client) => (await student.get(`/student/quizzes/${quiz}/live`).expect(200)).body;
    await a!.post(`/student/quizzes/${quiz}/attempts`).expect(409);
    await act('open', null).expect(204);
    const [first] = [await start(a!, quiz), await start(b!, quiz)];
    await a!.get(`/student/attempts/${first}`).expect(409);
    expect(await screen(a!)).toMatchObject({ state: 'LOBBY', question: null });
    await act('next', null).expect(204);
    // İki dəfə basılanda sual ötürülmür
    await act('next', null).expect(409);
    const seen = await screen(a!);
    expect(seen).toMatchObject({ state: 'QUESTION', index: 0, total: 3, question: { text: 'Bir' }, goal: { reached: 0, target: 3 } });
    expect(JSON.stringify(seen)).not.toContain('correct');
    expect((await board()).goal.teams).toHaveLength(2);
    await save(a!, first!, seen.question.id, p('b')).expect(204);
    // Sual açıq olanda şagird cavabının düz olduğunu görmür, müəllim görür
    expect((await screen(a!)).goal.reached).toBe(0);
    expect(await board()).toMatchObject({ goal: { reached: 1 }, choices: [{ id: p('b'), count: 1 }] });
    expect((await board()).students.find((row: { id: string }) => row.id === a!.user.id).cells).toEqual(['right', 'none', 'none']);
    await act('close', 0).expect(204);
    await save(a!, first!, seen.question.id, p('a')).expect(409);
    expect(await screen(a!)).toMatchObject({ state: 'CLOSED', question: null, goal: { reached: 1 } });
    await act('next', 0).expect(204);
    await a!.post(`/student/attempts/${first}/submit`).expect(409);
    await outsider.post(`/teacher/quizzes/${quiz}/live`, { action: 'end', seen: 1 }).expect(404);
    await act('end', 1).expect(204);
    // 3 sualdan 2-si verilib: a 1/2, b 0/2, gəlməyən 0
    expect(await cell(group, quiz, a!)).toMatchObject({ state: 'graded', percent: 50 });
    expect(await cell(group, quiz, b!)).toMatchObject({ state: 'graded', percent: 0 });
    expect(await cell(group, quiz, absent!)).toMatchObject({ state: 'missing' });
    expect((await a!.get(`/student/attempts/${first}`)).body).toMatchObject({ state: 'finished', points: 1, quiz: { maxPoints: 2 } });
    await act('open', null).expect(204);
    expect((await board()).state).toBe('ENDED');
  });

  it('komandasız quiz, planlanan vaxtı keçən quiz və boş otaq', async () => {
    const [student] = await students(1);
    const group = await newGroup(student!);
    const quiz = await newQuiz(group, live({ teams: 0, dueAt: at(-60), seconds: 5 }));
    // Planlanan vaxt keçib, amma quiz keçirilməyib: heç kim 0 almır
    expect(await cell(group, quiz, student!)).toMatchObject({ state: 'open' });
    const act = (action: string, seen: number | null) => teacher.post(`/teacher/quizzes/${quiz}/live`, { action, seen }).expect(204);
    await act('open', null);
    await start(student!, quiz);
    await act('end', null);
    expect((await teacher.get(`/teacher/quizzes/${quiz}`)).body).toMatchObject({ live: 'IDLE', locked: false });
    await act('open', null);
    const attempt = await start(student!, quiz);
    await act('next', null);
    const screen = (await student!.get(`/student/quizzes/${quiz}/live`)).body;
    expect(screen).toMatchObject({ goal: null, team: null });
    expect(screen.remaining).toBeLessThanOrEqual(5000);
    // Vaxt bitəndə sual özü bağlanır
    await api.prisma.quiz.update({ where: { id: quiz }, data: { liveEndsAt: new Date(Date.now() - 3000) } });
    expect((await student!.get(`/student/quizzes/${quiz}/live`)).body.state).toBe('CLOSED');
    await save(student!, attempt, screen.question.id, p('b')).expect(409);
  });
});
