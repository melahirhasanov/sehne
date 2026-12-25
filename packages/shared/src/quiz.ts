import { z } from 'zod';
import type { PersonRef } from './account.js';
import type { CourseFileRef, GradeScale, WorkState } from './courses.js';

export const QUESTION_TYPES = ['SINGLE', 'MULTI', 'TRUE_FALSE', 'SHORT', 'OPEN', 'MATCH', 'ORDER', 'GAP', 'CATEGORY', 'HOTSPOT', 'HIGHLIGHT', 'AUDIO'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
/** Bunları yalnız müəllim yoxlayır. */
export const isManual = (type: QuestionType) => type === 'OPEN' || type === 'AUDIO';
export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
/** LIVE: hamı eyni anda, sualı müəllim açır. FREE: son tarixə qədər. EXAM: təyin olunmuş vaxt. */
export const QUIZ_MODES = ['LIVE', 'FREE', 'EXAM'] as const;
export type QuizMode = (typeof QUIZ_MODES)[number];
export const PROCTOR_KINDS = ['TAB_HIDDEN', 'FULLSCREEN_EXIT', 'COPY', 'SECOND_DEVICE'] as const;
export type ProctorKind = (typeof PROCTOR_KINDS)[number];

export const MAX_QUESTIONS = 100;
export const MAX_POOL = 200;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
/** Son anda göndərilən cavab yolda itməsin deyə server bu qədər gözləyir. */
export const ANSWER_GRACE_MS = 5000;

const id = z.uuid();
const text = (max: number) => z.string().trim().max(max, `Mətn ${max} simvoldan qısa olmalıdır`);
const required = (max: number, message: string) => text(max).min(1, message);
const whole = (min: number, max: number) => z.number({ error: 'Rəqəm yaz' }).int('Tam rəqəm yaz').min(min, `Ən azı ${min}`).max(max, `Ən çox ${max}`);
const when = (message: string) => z.iso.datetime(message);
/** Hissənin açarı təsadüfidir, düzgün cavab haqqında heç nə demir. */
const partId = z.string().regex(/^[a-z0-9]{8}$/);
const item = z.object({ id: partId, text: required(500, 'Mətni yaz') });
export type Item = z.infer<typeof item>;
const unique = (list: readonly string[]) => new Set(list).size === list.length;
const items = (min: number, max: number) => z.array(item).min(min, `Ən azı ${min} variant yaz`).max(max, `Ən çox ${max} variant`).refine((list) => unique(list.map((entry) => entry.id)), 'Variantlar təkrarlanır');
const side = z.number({ error: 'Rəqəm yaz' }).min(0, 'Ən azı 0').max(100, 'Ən çox 100');

export const GAP = /\[([^[\]]+)\]/g;
export const gapAnswers = (source: string): string[][] => [...source.matchAll(GAP)].map((match) => match[1]!.split('|').map((part) => part.trim()).filter(Boolean));
export const wordsOf = (passage: string): string[] => passage.split(/\s+/).filter(Boolean);

const answerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SINGLE'), options: items(2, 10), correct: partId.or(z.literal('')) }),
  z.object({ type: z.literal('MULTI'), options: items(2, 10), correct: z.array(partId).min(1, 'Düzgün variantları seç') }),
  z.object({ type: z.literal('TRUE_FALSE'), correct: z.boolean() }),
  z.object({ type: z.literal('SHORT'), accept: z.array(required(200, 'Cavabı yaz')).min(1, 'Düzgün cavabı yaz').max(20, 'Ən çox 20 cavab') }),
  z.object({ type: z.literal('OPEN') }),
  z.object({ type: z.literal('AUDIO') }),
  z.object({ type: z.literal('MATCH'), pairs: z.array(z.object({ id: partId, left: required(300, 'Sol tərəfi yaz'), rightId: partId, right: required(300, 'Sağ tərəfi yaz') })).min(2, 'Ən azı 2 cüt yaz').max(12, 'Ən çox 12 cüt') }),
  /** items düzgün ardıcıllıqdadır */
  z.object({ type: z.literal('ORDER'), items: items(2, 12) }),
  /** "I [have been|'ve been] to London" */
  z.object({ type: z.literal('GAP'), source: required(5000, 'Boşluqlu mətni yaz') }),
  z.object({ type: z.literal('CATEGORY'), categories: z.array(z.object({ id: partId, text: required(200, 'Kateqoriyanın adını yaz'), items: z.array(item).max(20, 'Ən çox 20 söz') })).min(2, 'Ən azı 2 kateqoriya yaz').max(6, 'Ən çox 6 kateqoriya') }),
  /** Şəklin faizi ilə düzbucaqlı */
  z.object({ type: z.literal('HOTSPOT'), area: z.object({ x: side, y: side, w: side, h: side }) }),
  z.object({ type: z.literal('HIGHLIGHT'), passage: required(5000, 'Mətni yaz'), correct: z.array(z.number().int().min(0)).min(1, 'Düzgün sözləri seç') }),
]);
export type QuestionAnswer = z.infer<typeof answerSchema>;

export const quizQuestionSchema = z
  .object({
    text: required(5000, 'Sualı yaz'),
    /** Sualın şəkli və ya səsi */
    fileId: id.nullable(),
    topic: text(80),
    difficulty: z.enum(DIFFICULTIES),
    tags: z.array(required(40, 'Etiketi yaz')).max(10, 'Ən çox 10 etiket').transform((list) => [...new Set(list)]),
    explanation: text(3000),
    answer: answerSchema,
  })
  .superRefine(({ answer, fileId }, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: path.split('.'), message });
    const has = (options: Item[], value: string) => options.some((option) => option.id === value);
    if (answer.type === 'SINGLE' && !has(answer.options, answer.correct)) issue('answer.correct', 'Düzgün variantı seç');
    if (answer.type === 'MULTI' && (!unique(answer.correct) || !answer.correct.every((value) => has(answer.options, value)))) issue('answer.correct', 'Düzgün variantları seç');
    if (answer.type === 'MATCH' && !unique(answer.pairs.flatMap((pair) => [pair.id, pair.rightId]))) issue('answer.pairs', 'Cütlər təkrarlanır');
    if (answer.type === 'GAP') {
      const gaps = gapAnswers(answer.source);
      if (!gaps.length || gaps.some((list) => !list.length)) issue('answer.source', 'Cavabı kvadrat mötərizədə yaz, məsələn: I [have been] to London');
      else if (gaps.length > 30) issue('answer.source', 'Ən çox 30 boşluq');
    }
    if (answer.type === 'CATEGORY') {
      if (!unique(answer.categories.flatMap((category) => [category.id, ...category.items.map((entry) => entry.id)]))) issue('answer.categories', 'Sözlər təkrarlanır');
      if (answer.categories.reduce((sum, category) => sum + category.items.length, 0) < 2) issue('answer.categories', 'Kateqoriyalara ən azı 2 söz əlavə et');
    }
    if (answer.type === 'HOTSPOT') {
      if (!fileId) issue('fileId', 'Şəkil əlavə et');
      if (answer.area.w < 2 || answer.area.h < 2) issue('answer.area', 'Düzgün sahəni böyüt, ən azı 2%');
      else if (answer.area.x + answer.area.w > 100 || answer.area.y + answer.area.h > 100) issue('answer.area', 'Sahə şəkildən kənara çıxır');
    }
    if (answer.type === 'HIGHLIGHT' && answer.correct.some((index) => index >= wordsOf(answer.passage).length)) issue('answer.correct', 'Düzgün sözləri seç');
  });
export type QuestionInput = z.output<typeof quizQuestionSchema>;
export type BankRow = QuestionInput & { id: string; /** Şagirdlərin məşqinə açıqdır */ practice: boolean; file: CourseFileRef | null; updatedAt: string };
export const bankQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  topic: z.string().trim().max(80).default(''),
  tag: z.string().trim().max(40).default(''),
  type: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().min(1).max(MAX_POOL).default(30),
});
export type BankPage = { items: BankRow[]; total: number; page: number; pageSize: number; topics: string[]; tags: string[] };
export type ImportResult = { added: number; errors: { row: number; message: string }[] };

const score = z.number({ error: 'Balı yaz' }).max(100, 'Ən çox 100 bal').refine((value) => Number.isInteger(Math.round(value * 100) / 25), 'Bal 0,25 addımla yazılır');
const points = score.refine((value) => value > 0, 'Bal 0-dan böyük olmalıdır');
const paperSchema = z
  .object({
    questions: z.array(z.object({ points, question: quizQuestionSchema })).max(MAX_QUESTIONS, `Ən çox ${MAX_QUESTIONS} sual`),
    /** Hər şagird hovuzdan təsadüfi "take" sual alır. */
    pools: z.array(z.object({ name: required(80, 'Hovuzun adını yaz'), take: whole(1, MAX_QUESTIONS), points, questions: z.array(quizQuestionSchema).min(1, 'Hovuza sual əlavə et').max(MAX_POOL, `Ən çox ${MAX_POOL} sual`) }).refine((pool) => pool.take <= pool.questions.length, { path: ['take'], message: 'Hovuzda bu qədər sual yoxdur' })).max(10, 'Ən çox 10 hovuz'),
  })
  .superRefine((paper, ctx) => {
    const count = paper.questions.length + paper.pools.reduce((sum, pool) => sum + pool.take, 0);
    if (!count) ctx.addIssue({ code: 'custom', path: ['questions'], message: 'Ən azı bir sual əlavə et' });
    if (count > MAX_QUESTIONS) ctx.addIssue({ code: 'custom', path: ['questions'], message: `Bir şagirdə ən çox ${MAX_QUESTIONS} sual düşə bilər` });
  });
export type QuizPaper = z.output<typeof paperSchema>;
export const paperPoints = (paper: { questions: { points: number }[]; pools: { take: number; points: number }[] }) => paper.questions.reduce((sum, row) => sum + row.points, 0) + paper.pools.reduce((sum, pool) => sum + pool.take * pool.points, 0);

export const quizInputSchema = z
  .object({
    title: required(200, 'Adını yaz'),
    text: text(10_000),
    mode: z.enum(QUIZ_MODES),
    opensAt: when('Başlama vaxtını seç').nullable(),
    dueAt: when('Vaxtı seç'),
    /** Bir cəhd üçün dəqiqə. Boşdursa, son tarixə qədər. */
    minutes: whole(1, 600).nullable(),
    attempts: whole(1, 10),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    proctor: z.boolean(),
    /** 0: komanda çağırışı yoxdur */
    teams: z.number().int().min(0).max(6).refine((value) => value !== 1, 'Ən azı 2 komanda'),
    /** Ortaq məqsəd: mümkün düzgün cavabların neçə faizi */
    goal: whole(10, 100),
    /** Canlı quizdə bir sualın vaxtı */
    seconds: whole(5, 600).nullable(),
    /** Boşdursa, suallar dəyişmir */
    paper: paperSchema.nullable(),
    published: z.boolean(),
  })
  .superRefine((quiz, ctx) => {
    if (quiz.mode === 'EXAM' && !quiz.opensAt) ctx.addIssue({ code: 'custom', path: ['opensAt'], message: 'Başlama vaxtını seç' });
    if (quiz.mode === 'EXAM' && !quiz.minutes) ctx.addIssue({ code: 'custom', path: ['minutes'], message: 'İmtahanın müddətini yaz' });
    if (quiz.mode !== 'LIVE' && quiz.opensAt && quiz.opensAt >= quiz.dueAt) ctx.addIssue({ code: 'custom', path: ['dueAt'], message: 'Bitmə başlamadan sonra olmalıdır' });
    if (quiz.mode === 'LIVE' && quiz.paper?.pools.length) ctx.addIssue({ code: 'custom', path: ['paper', 'pools'], message: 'Canlı quizdə hamı eyni sualı görür, hovuzu çıxar' });
  })
  // Rejimə aid olmayan ayarlar saxlanmır.
  .transform((quiz) => (quiz.mode === 'LIVE' ? { ...quiz, opensAt: null, minutes: null, attempts: 1, shuffleQuestions: false, proctor: false } : { ...quiz, teams: 0, seconds: null, proctor: quiz.mode === 'EXAM' && quiz.proctor }));
export type QuizInput = z.output<typeof quizInputSchema>;

export const quizStudentSchema = z.object({ extraMinutes: whole(0, 600), extraAttempts: whole(0, 10), /** Bu şagird üçün ayrıca son tarix */ until: when('Vaxtı seç').nullable(), excused: z.boolean() });
export type QuizStudentInput = z.infer<typeof quizStudentSchema>;
export const quizReviewSchema = z.object({ review: z.boolean() });
export const attemptGradesSchema = z.object({ grades: z.array(z.object({ questionId: id, /** Avtomatik bal kəsr ola bilər, ona görə burada addım yoxlanmır */ points: z.number({ error: 'Balı yaz' }).min(0, 'Bal mənfi olmur').max(100, 'Ən çox 100 bal').transform((value) => Math.round(value * 100) / 100), feedback: text(3000) })).max(MAX_QUESTIONS) });
/** seen: müəllimin gördüyü sual. İki dəfə basılsa, sual ötürülmür. */
export const liveActionSchema = z.object({ action: z.enum(['open', 'next', 'close', 'end']), seen: z.number().int().min(0).nullable() });
export type LiveAction = z.infer<typeof liveActionSchema>['action'];

export const answerValueSchema = z.union([z.boolean(), z.string().max(20_000), z.array(z.union([z.string().max(20), z.number().int()])).max(1000), z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).strict(), z.record(z.string().max(20), z.string().max(300))]).nullable();
export type AnswerValue = z.infer<typeof answerValueSchema>;
export const answersSchema = z.object({ answers: z.array(z.object({ questionId: id, value: answerValueSchema })).min(1).max(MAX_QUESTIONS) });
export const proctorEventSchema = z.object({ kind: z.enum(['TAB_HIDDEN', 'FULLSCREEN_EXIT', 'COPY']) });

/** Şagirdə gedən sual. Düzgün cavab bu tipdə yoxdur. */
export type PublicQuestion = { id: string; type: QuestionType; text: string; file: CourseFileRef | null; points: number; options: Item[]; /** Uyğunlaşdırma və kateqoriya: hər biri üçün options-dan biri seçilir */ left: Item[]; /** Boşluqlu mətnin hissələri, aralarında boşluq var */ parts: string[]; words: string[] };

export type QuizInfo = { id: string; title: string; text: string; group: PersonRef; mode: QuizMode; opensAt: string | null; dueAt: string; minutes: number | null; attempts: number; maxPoints: number; scale: GradeScale; proctor: boolean; count: number };
export type LiveState = 'IDLE' | 'LOBBY' | 'QUESTION' | 'CLOSED' | 'ENDED';
export type AttemptRow = { id: string; number: number; startedAt: string; submittedAt: string | null; auto: boolean; points: number | null; signals: number };
export type QuizStudentRow = PersonRef & { state: WorkState; percent: number | null; points: number | null; extra: QuizStudentInput; attempts: AttemptRow[] };
export type TeacherQuestion = { id: string; pool: number | null; points: number; file: CourseFileRef | null; question: QuestionInput };
export type TeacherQuiz = QuizInfo & {
  published: boolean; archived: boolean; review: boolean; /** Hamı bitirib, cavabları göstərmək olar */ finished: boolean; locked: boolean; live: LiveState;
  settings: Omit<QuizInput, 'paper' | 'published' | 'title' | 'text'>; questions: TeacherQuestion[]; pools: { name: string; take: number; points: number }[]; rows: QuizStudentRow[];
};
export type StudentQuiz = QuizInfo & {
  state: WorkState; /** Bu şagirdin öz son tarixi */ until: string; live: LiveState; left: number; running: string | null; canStart: boolean; reason: string | null; percent: number | null; points: number | null; results: Omit<AttemptRow, 'signals'>[];
};
/** remaining: serverin saydığı qalan millisaniyə. Brauzerin saatı istifadə olunmur. */
export type RunningAttempt = { state: 'running'; id: string; quiz: QuizInfo; number: number; remaining: number | null; questions: PublicQuestion[]; answers: Record<string, AnswerValue>; files: Record<string, CourseFileRef> };
export type ReviewAnswer = { question: PublicQuestion; value: AnswerValue; file: CourseFileRef | null; points: number | null; feedback: string; /** Yalnız müəllimə və cavablar açılanda */ solution: { answer: QuestionAnswer; explanation: string } | null };
export type FinishedAttempt = { state: 'finished'; id: string; quiz: QuizInfo; number: number; submittedAt: string; auto: boolean; points: number | null; /** Cavablar hələ gizlidirsə, null */ answers: ReviewAnswer[] | null; feedback: { text: string; feedback: string }[] };
export type StudentAttempt = RunningAttempt | FinishedAttempt;
export type TeacherAttempt = { id: string; quiz: QuizInfo; archived: boolean; student: PersonRef; number: number; startedAt: string; submittedAt: string | null; auto: boolean; points: number | null; answers: ReviewAnswer[]; events: { kind: ProctorKind; at: string }[]; next: string | null };

export type LiveTeam = { name: number; members: string[]; correct: number };
export type LiveGoal = { reached: number; target: number; teams: LiveTeam[] };
export type LiveCell = 'none' | 'right' | 'part' | 'wrong' | 'check';
export type TeacherLive = { state: LiveState; index: number | null; remaining: number | null; total: number; question: TeacherQuestion | null; questions: { id: string; text: string }[]; students: (PersonRef & { joined: boolean; team: number | null; cells: LiveCell[] })[]; choices: { id: string; count: number }[]; goal: LiveGoal | null };
export type StudentLive = { state: LiveState; index: number | null; total: number; remaining: number | null; question: PublicQuestion | null; value: AnswerValue; attempt: string; team: { name: number; members: string[] } | null; goal: Omit<LiveGoal, 'teams'> | null };

export type QuestionStats = { id: string; text: string; type: QuestionType; topic: string; count: number; /** Qazanılan balın orta faizi */ percent: number | null; right: number; wrong: { text: string; count: number } | null };
export type QuizAnalysis = { attempts: number; questions: QuestionStats[]; topics: { topic: string; percent: number; count: number }[] };
