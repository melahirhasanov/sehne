import { fold, type QuestionAnswer, type QuestionInput } from '@sehne/shared';
import { partId } from '../src/courses/bank-import.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

const DAY = 86_400_000;
const parts = (...texts: string[]) => texts.map((text) => ({ id: partId(), text }));
const choice = (texts: string[], right: number): QuestionAnswer => { const options = parts(...texts); return { type: 'SINGLE', options, correct: options[right]!.id }; };
const several = (texts: string[], right: number[]): QuestionAnswer => { const options = parts(...texts); return { type: 'MULTI', options, correct: right.map((index) => options[index]!.id) }; };
const ask = (text: string, answer: QuestionAnswer, topic: string, difficulty: QuestionInput['difficulty'] = 'MEDIUM', explanation = '', tags: string[] = ['B1']): QuestionInput => ({ text, answer, topic, difficulty, explanation, tags, fileId: null });

const QUESTIONS: QuestionInput[] = [
  ask('She ___ in Baku since 2019.', choice(['lives', 'has lived', 'lived', 'is living'], 1), 'Present Perfect', 'EASY', '"Since" ilə bu günə qədər davam edən iş Present Perfect-də yazılır.'),
  ask('Hansı sözlər Present Perfect ilə tez-tez işlənir?', several(['already', 'yesterday', 'yet', 'last year', 'just'], [0, 2, 4]), 'Present Perfect', 'MEDIUM', 'Yesterday və last year bitmiş vaxtdır, onlarla Past Simple işlənir.'),
  ask('"I have been to Sheki last summer" cümləsi düzgündür.', { type: 'TRUE_FALSE', correct: false }, 'Present Perfect', 'EASY', 'Last summer bitmiş vaxtdır: I went to Sheki last summer.'),
  ask('"Write" felinin üçüncü formasını yaz.', { type: 'SHORT', accept: ['written'] }, 'Feillər', 'EASY'),
  ask('Boşluqları doldur.', { type: 'GAP', source: "We [have never seen|'ve never seen] snow, but Lala [saw] it last winter." }, 'Present Perfect', 'HARD'),
  ask('Sözləri tərcümə ilə birləşdir.', { type: 'MATCH', pairs: [['luggage', 'baqaj'], ['departure', 'uçuş'], ['boarding pass', 'minik talonu'], ['delay', 'gecikmə']].map(([left, right]) => ({ id: partId(), left: left!, rightId: partId(), right: right! })) }, 'Səyahət', 'EASY'),
  ask('Cümləni düzgün sıra ilə qur.', { type: 'ORDER', items: parts('Have', 'you', 'ever', 'been', 'abroad?') }, 'Söz sırası', 'MEDIUM'),
  ask('Sözləri qruplara ayır.', { type: 'CATEGORY', categories: [{ id: partId(), text: 'Hava limanı', items: parts('gate', 'runway', 'check-in desk') }, { id: partId(), text: 'Otel', items: parts('reception', 'double room') }] }, 'Səyahət', 'MEDIUM'),
  ask('Mətndə iki səhv sözü tap.', { type: 'HIGHLIGHT', passage: 'My brother have visited London twice and he has buy many books there.', correct: [2, 9] }, 'Present Perfect', 'HARD', 'My brother has visited... he has bought...'),
  ask('Heç vaxt unutmadığın səyahət haqqında 4-5 cümlə yaz.', { type: 'OPEN' }, 'Yazı', 'HARD'),
  ask('Uçuş $t = \\frac{s}{v}$ saat çəkir. $s = 900$ km və $v = 600$ km/saat olsa, neçə saatdır?', { type: 'SHORT', accept: ['1,5', '1 saat 30 dəqiqə'] }, 'Səyahət', 'MEDIUM', '$900 : 600 = 1{,}5$'),
];

/** Nümunə kursa sual bankı, sərbəst quiz, imtahan və canlı quiz. */
export async function seedQuizzes(prisma: PrismaService): Promise<boolean> {
  if ((await prisma.bankQuestion.count()) || (await prisma.quiz.count())) return false;
  const group = await prisma.courseGroup.findFirst({ where: { name: 'B1 axşam qrupu', archivedAt: null, teachers: { some: { teacher: { email: 'muellim@sehne.test' } } } }, include: { teachers: { include: { teacher: true } } } });
  const owner = group?.teachers.find(({ teacher }) => teacher.email === 'muellim@sehne.test')?.teacherId;
  if (!group || !owner) return false;
  const at = (days: number) => new Date(Date.now() + days * DAY);
  await prisma.$transaction(async (tx) => {
    await tx.bankQuestion.createMany({ data: QUESTIONS.map((question) => ({ ownerId: owner, type: question.answer.type, topic: question.topic, difficulty: question.difficulty, tags: question.tags, searchText: fold([question.text, question.topic, ...question.tags].join(' ')), content: question })) });
    const quiz = async (title: string, text: string, due: number, questions: QuestionInput[], settings: { mode: 'LIVE' | 'FREE' | 'EXAM'; opensAt?: Date; minutes?: number; attempts?: number; proctor?: boolean; teams?: number; seconds?: number }) => {
      const { id } = await tx.assignment.create({ data: { groupId: group.id, title, text, category: settings.mode === 'EXAM' ? 'EXAM' : 'QUIZ', online: true, dueAt: at(due), maxPoints: questions.length, latePolicy: 'CLOSED', latePenalty: 0, rubric: [], publishedAt: new Date() } });
      await tx.quiz.create({ data: { id, attempts: 1, proctor: false, teams: 0, goal: 70, shuffleQuestions: settings.mode !== 'LIVE', shuffleOptions: true, pools: [], ...settings, questions: { create: questions.map((content, position) => ({ position, points: 1, content })) } } });
    };
    await quiz('Quiz: Present Perfect', 'İki cəhdin var, ən yaxşısı sayılır.', 4, QUESTIONS.slice(0, 7), { mode: 'FREE', attempts: 2 });
    await quiz('Modul 2 imtahanı', 'Lüğətdən istifadə etmək olmaz.', 6, QUESTIONS, { mode: 'EXAM', opensAt: at(-0.05), minutes: 30, proctor: true });
    await quiz('Canlı quiz: səyahət', '', 2, [QUESTIONS[0]!, QUESTIONS[2]!, QUESTIONS[5]!, QUESTIONS[3]!], { mode: 'LIVE', teams: 2, seconds: 60 });
  });
  return true;
}
