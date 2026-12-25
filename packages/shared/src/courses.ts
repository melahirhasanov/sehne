import { z } from 'zod';
import type { PersonRef } from './account.js';
import type { QuizMode } from './quiz.js';
import type { LessonHistory, MissedLesson, RecordingRow, RoomPhase, RosterRow } from './room.js';

export const GRADE_SCALES = ['FIVE', 'TEN', 'HUNDRED'] as const;
export type GradeScale = (typeof GRADE_SCALES)[number];
/** Quiz və imtahan indi kağız üzərində keçirilib əl ilə yazıla bilər. */
export const WORK_CATEGORIES = ['ASSIGNMENT', 'QUIZ', 'EXAM'] as const;
export type WorkCategory = (typeof WORK_CATEGORIES)[number];
export const GRADE_CATEGORIES = ['QUIZ', 'ASSIGNMENT', 'EXAM', 'ATTENDANCE'] as const;
export type GradeCategory = (typeof GRADE_CATEGORIES)[number];
export const LATE_POLICIES = ['ACCEPT', 'PENALTY', 'CLOSED'] as const;
export type LatePolicy = (typeof LATE_POLICIES)[number];
export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'LEFT_EARLY', 'ABSENT', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/** Şagird qrupun ortalamasını yalnız bu qədər qiymətli şagird olanda görür. */
export const GROUP_AVERAGE_MIN = 5;
export const COURSE_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const MAX_FILES = 10;
export const COURSE_FILE_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.mp3,image/jpeg,image/png,image/webp';

const DIVISOR: Record<GradeScale, number> = { FIVE: 20, TEN: 10, HUNDRED: 1 };
export const SCALE_MAX: Record<GradeScale, number> = { FIVE: 5, TEN: 10, HUNDRED: 100 };
/** Bazada həmişə faiz var, şkala yalnız göstərişdir. 86.25 -> "4,3" / "8,6" / "86,3" */
export const showScore = (percent: number, scale: GradeScale): string => String(Math.round((percent / DIVISOR[scale]) * 10 + 1e-9) / 10).replace('.', ',');

const id = z.uuid();
const text = (max: number) => z.string().trim().max(max, `Mətn ${max} simvoldan qısa olmalıdır`);
const required = (max: number, message: string) => text(max).min(1, message);
const link = z.string().trim().max(500, 'Link çox uzundur').refine((value) => !value || /^https?:\/\/[^\s/.]+\.[^\s]+$/i.test(value), 'Linki tam yaz, məsələn https://sayt.az');
const day = z.string().refine((value) => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), 'Tarixi seç');
const when = (message: string) => z.string({ error: message }).refine((value) => z.iso.datetime().safeParse(value).success, message);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Saatı seç');
const percent = z.number({ error: 'Rəqəm yaz' }).int('Tam rəqəm yaz').min(0, '0 və ya çox yaz').max(100, '100-dən çox olmaz');
const fileIds = z.array(id).max(MAX_FILES, `Ən çox ${MAX_FILES} fayl`).refine((list) => new Set(list).size === list.length, 'Fayl təkrarlanır');

export const policySchema = z.object({
  scale: z.enum(GRADE_SCALES),
  weights: z.object({ QUIZ: percent, ASSIGNMENT: percent, EXAM: percent, ATTENDANCE: percent }).refine((w) => w.QUIZ + w.ASSIGNMENT + w.EXAM + w.ATTENDANCE === 100, 'Çəkilərin cəmi 100 olmalıdır'),
  attendance: z.object({ PRESENT: percent, LATE: percent, LEFT_EARLY: percent, ABSENT: percent }),
  /** Avtomatik təklif: dərsin bu faizindən az olan qayıbdır, bu dəqiqədən gec gələn gecikib, bu faizdən az qalan erkən çıxıb. */
  presence: z
    .object({ absentBelow: percent, lateAfter: z.number({ error: 'Rəqəm yaz' }).int('Tam rəqəm yaz').min(0, '0 və ya çox yaz').max(120, 'Ən çox 120 dəqiqə'), leftBelow: percent })
    .refine((value) => value.leftBelow >= value.absentBelow, { path: ['leftBelow'], message: 'Qayıb faizindən az olmasın' })
    .default({ absentBelow: 25, lateAfter: 10, leftBelow: 75 }),
});
export type GradePolicy = z.infer<typeof policySchema>;
export const DEFAULT_POLICY: GradePolicy = {
  scale: 'HUNDRED',
  weights: { QUIZ: 25, ASSIGNMENT: 25, EXAM: 40, ATTENDANCE: 10 },
  attendance: { PRESENT: 100, LATE: 70, LEFT_EARLY: 50, ABSENT: 0 },
  presence: { absentBelow: 25, lateAfter: 10, leftBelow: 75 },
};

export const courseInputSchema = z.object({ name: required(120, 'Kursun adını yaz'), description: text(2000), archived: z.boolean().default(false) });
export type CourseInput = z.infer<typeof courseInputSchema>;

/** weekday: 1 bazar ertəsi, 7 bazar */
export const scheduleRuleSchema = z
  .object({ weekday: z.number().int().min(1).max(7), start: clock, end: clock, place: text(120), link })
  .refine((rule) => rule.end > rule.start, { path: ['end'], message: 'Bitmə başlamadan sonra olmalıdır' });
export type ScheduleRuleInput = z.infer<typeof scheduleRuleSchema>;

const YEARS_2 = 2 * 366 * 86_400_000;
export const groupInputSchema = z
  .object({
    name: required(120, 'Qrupun adını yaz'),
    startsOn: day,
    endsOn: day,
    teacherIds: z.array(id).max(10, 'Ən çox 10 müəllim').transform((list) => [...new Set(list)]),
    schedule: z.array(scheduleRuleSchema).max(14, 'Həftədə ən çox 14 dərs'),
    policy: policySchema,
    archived: z.boolean().default(false),
  })
  .superRefine((group, ctx) => {
    if (group.endsOn < group.startsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Bitmə başlamadan sonra olmalıdır' });
    else if (Date.parse(group.endsOn) - Date.parse(group.startsOn) > YEARS_2) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Qrup ən çox 2 il davam edir' });
    group.schedule.forEach((rule, index) => {
      if (group.schedule.some((other, position) => position < index && other.weekday === rule.weekday && other.start < rule.end && rule.start < other.end)) ctx.addIssue({ code: 'custom', path: ['schedule', index, 'start'], message: 'Bu saatda qrupun başqa dərsi var' });
    });
  });
export type GroupInput = z.infer<typeof groupInputSchema>;

export const addStudentsSchema = z.object({ studentIds: z.array(id).min(1, 'Şagird seç').max(100) });
export const peopleQuerySchema = z.object({ role: z.enum(['TEACHER', 'STUDENT']), q: z.string().trim().max(100).default('') });
export const coursesQuerySchema = z.object({ q: z.string().trim().max(100).default(''), archived: z.enum(['true', 'false']).default('false').transform((value) => value === 'true') });

/** Qarışan simvollar (0/O, 1/I/L) yoxdur. */
export const JOIN_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const JOIN_LENGTH = 8;
const joinCode = z.string().transform((value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')).refine((value) => value.length === JOIN_LENGTH, `Kod ${JOIN_LENGTH} simvoldur`);
export const joinSchema = z.object({ code: joinCode });
export const signUpSchema = z.object({
  code: joinCode,
  name: z.string().trim().min(2, 'Ad və soyadı yaz').max(100, 'Ad 100 hərfdən qısa olmalıdır'),
  email: z.string().trim().toLowerCase().max(254, 'E-poçt çox uzundur').pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com')),
});

export const postSchema = z.object({ text: required(5000, 'Elanı yaz') });
export const commentSchema = z.object({ text: required(1000, 'Şərhi yaz') });
export const feedQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) });

export const lessonInputSchema = z
  .object({ startsAt: when('Başlama vaxtını seç'), endsAt: when('Bitmə vaxtını seç'), topic: text(200), note: text(4000), place: text(120), link, cancelled: z.boolean() })
  .superRefine((lesson, ctx) => {
    const minutes = (Date.parse(lesson.endsAt) - Date.parse(lesson.startsAt)) / 60_000;
    if (minutes <= 0) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Bitmə başlamadan sonra olmalıdır' });
    else if (minutes > 720) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Dərs 12 saatdan uzun ola bilməz' });
  });
export type LessonInput = z.infer<typeof lessonInputSchema>;
/** 2026-12, Bakı vaxtı ilə */
export const bakuMonth = (iso: string) => new Date(Date.parse(iso) + 4 * 3_600_000).toISOString().slice(0, 7);
export const journalQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });
export const attendanceInputSchema = z.object({ marks: z.array(z.object({ studentId: id, status: z.enum(ATTENDANCE_STATUSES).nullable() })).max(500) });

export const materialInputSchema = z
  .object({ title: required(200, 'Materialın adını yaz'), text: text(5000), url: link, lessonId: id.nullable(), fileIds })
  .refine((item) => item.text || item.url || item.fileIds.length, { path: ['text'], message: 'Mətn, link və ya fayl əlavə et' });
export type MaterialInput = z.infer<typeof materialInputSchema>;

const points = z.number({ error: 'Balı yaz' }).min(0, 'Bal mənfi olmur').max(1000, 'Ən çox 1000 bal').refine((value) => Number.isInteger(Math.round(value * 100) / 25), 'Bal 0,25 addımla yazılır');
const rubricRow = z.object({ title: required(120, 'Meyarın adını yaz'), description: text(500), points: points.refine((value) => value > 0, 'Bal 0-dan böyük olmalıdır') });
export type RubricRow = z.infer<typeof rubricRow>;
export const assignmentInputSchema = z
  .object({
    title: required(200, 'Tapşırığın adını yaz'),
    text: text(10_000),
    category: z.enum(WORK_CATEGORIES),
    /** true: şagird işi saytda təhvil verir. false: iş kağızdadır, müəllim yalnız bal yazır. */
    online: z.boolean(),
    dueAt: when('Son tarixi seç'),
    maxPoints: points.refine((value) => value > 0, 'Bal 0-dan böyük olmalıdır'),
    latePolicy: z.enum(LATE_POLICIES),
    /** Hər başlanan gecikmə günü üçün, faiz */
    latePenalty: percent,
    rubric: z.array(rubricRow).max(20, 'Ən çox 20 meyar'),
    fileIds,
    published: z.boolean(),
  })
  .refine((item) => item.latePolicy !== 'PENALTY' || item.latePenalty > 0, { path: ['latePenalty'], message: 'Neçə faiz çıxılacağını yaz' })
  .transform((item) => (item.rubric.length ? { ...item, maxPoints: item.rubric.reduce((sum, row) => sum + row.points, 0) } : item));
export type AssignmentInput = z.output<typeof assignmentInputSchema>;

export const submissionInputSchema = z
  .object({ text: text(20_000), url: link, fileIds })
  .refine((item) => item.text || item.url || item.fileIds.length, { path: ['text'], message: 'Cavab yaz, link və ya fayl əlavə et' });
export type SubmissionInput = z.infer<typeof submissionInputSchema>;

const seenAt = z.iso.datetime().nullable();
export const gradeInputSchema = z.object({
  excused: z.boolean(),
  points: points.nullable(),
  /** Meyar cədvəli varsa, hər meyarın balı. Ümumi bal onların cəmidir. */
  rubric: z.array(points).max(20),
  feedback: text(5000),
  /** Müəllimin gördüyü təhvil vaxtı: şagird işi bu arada dəyişibsə, qiymət yazılmır. */
  seenAt,
});
export type GradeInput = z.infer<typeof gradeInputSchema>;
export const returnSchema = z.object({ feedback: required(5000, 'Nəyi düzəltməli olduğunu yaz'), seenAt });
export const scoresInputSchema = z.object({ scores: z.array(z.object({ studentId: id, points: points.nullable(), excused: z.boolean() })).max(500) });

/** x, y: şəkildə yerin faizi. page: sənədin səhifəsi. */
export const fileNotesSchema = z.object({
  notes: z.array(z.object({ text: required(500, 'Qeydi yaz'), x: z.number().min(0).max(100).nullable(), y: z.number().min(0).max(100).nullable(), page: z.number({ error: 'Rəqəm yaz' }).int().min(1, 'Səhifə 1-dən başlayır').max(9999).nullable() })).max(50, 'Ən çox 50 qeyd'),
});
export type FileNote = z.infer<typeof fileNotesSchema>['notes'][number];

export type CourseFileKind = 'image' | 'pdf' | 'word' | 'excel' | 'powerpoint' | 'audio' | 'webm' | 'm4a';
/** Brauzerin yazdığı səs MP3 olmur. */
export const isAudio = (kind: CourseFileKind) => kind === 'audio' || kind === 'webm' || kind === 'm4a';
export type CourseFileRef = { id: string; name: string; size: number; kind: CourseFileKind };
export type MarkedFile = CourseFileRef & { notes: FileNote[] };

/**
 * open: vaxtı var. pending: yoxlanmalıdır. returned: düzəliş üçün qaytarılıb. missing: vaxtı keçib, verilməyib (0).
 * excused: üzrlü, hesaba düşmür. skipped: şagird qrupa son tarixdən sonra qoşulub, hesaba düşmür.
 */
export const WORK_STATES = ['open', 'pending', 'returned', 'graded', 'missing', 'excused', 'skipped'] as const;
export type WorkState = (typeof WORK_STATES)[number];

export type CourseRow = { id: string; name: string; description: string; archived: boolean; groups: number; students: number };
export type CourseDetail = CourseRow & { average: number | null; list: { id: string; name: string; archived: boolean; teachers: string[]; students: number; startsOn: string; endsOn: string; average: number | null }[] };
export type GroupStudent = PersonRef & { email: string; joinedAt: string; invited: boolean };
export type AdminGroup = GroupInput & { id: string; course: PersonRef; teachers: PersonRef[]; students: GroupStudent[]; /** Cədvəl dəyişəndə toxunulmayan, müəllimin redaktə etdiyi dərslər */ kept: number };
export type CoursePerson = PersonRef & { email: string };

export type GroupHome = {
  id: string; name: string; course: string; role: 'teacher' | 'student'; archived: boolean; teachers: string[]; scale: GradeScale; startsOn: string; endsOn: string;
  schedule: ScheduleRuleInput[]; students: number; /** Yalnız müəllimə */ joinCode: string | null;
};
export type FeedComment = { id: string; author: string; mine: boolean; teacher: boolean; removable: boolean; text: string; at: string };
export type FeedPost = { id: string; author: string; mine: boolean; text: string; at: string; edited: boolean; comments: FeedComment[] };
export type LessonRow = { id: string; startsAt: string; endsAt: string; topic: string; note: string; place: string; link: string; cancelled: boolean; /** Yalnız şagirdin özününkü */ attendance: AttendanceStatus | null; /** Yalnız müəllimə: qeyd olunan şagird sayı */ marked: number; /** Video otaq indi açıqdır */ live: boolean };
export type MaterialRow = { id: string; title: string; text: string; url: string; embed: string | null; lesson: { id: string; startsAt: string; topic: string } | null; files: CourseFileRef[]; at: string };
export type TeacherLesson = LessonRow & { group: PersonRef; archived: boolean; roster: RosterRow[]; materials: MaterialRow[]; recordings: RecordingRow[]; phase: RoomPhase; history: LessonHistory[] };

export type WorkRow = { id: string; title: string; category: WorkCategory; online: boolean; dueAt: string; maxPoints: number; /** Saytda keçirilən quiz və ya imtahandırsa */ quiz: QuizMode | null };
export type TeacherWorkRow = WorkRow & { published: boolean; pending: number; graded: number; students: number };
export type StudentWorkRow = WorkRow & { group: PersonRef; state: WorkState; percent: number | null; points: number | null; late: boolean };
type WorkDetail = WorkRow & { text: string; latePolicy: LatePolicy; latePenalty: number; rubric: RubricRow[]; files: CourseFileRef[] };
export type WorkCell = { state: WorkState; percent: number | null; points: number | null; late: boolean };
export type TeacherWork = WorkDetail & { group: PersonRef; scale: GradeScale; archived: boolean; published: boolean; hasGrades: boolean; rows: (PersonRef & WorkCell & { submittedAt: string | null })[] };
export type SubmissionView = WorkCell & { text: string; url: string; files: MarkedFile[]; submittedAt: string | null; /** Gecikməyə görə çıxılan faiz */ penalty: number; feedback: string; rubricPoints: number[] };
export type TeacherSubmission = { work: WorkDetail & { group: PersonRef; scale: GradeScale; archived: boolean }; student: PersonRef; submission: SubmissionView; /** Növbəti yoxlanmamış iş */ next: string | null };
export type StudentWork = WorkDetail & { group: PersonRef; scale: GradeScale; canSubmit: boolean; submission: SubmissionView };

export type Journal = {
  group: PersonRef & { course: string; scale: GradeScale; weights: GradePolicy['weights'] };
  works: WorkRow[];
  lessons: { id: string; startsAt: string; topic: string }[];
  rows: { student: PersonRef; average: number | null; categories: Record<GradeCategory, number | null>; works: Record<string, WorkCell>; attendance: Record<string, AttendanceStatus> }[];
  average: number | null;
};
export type ReportResult = { id: string; title: string; at: string; state: WorkState | AttendanceStatus; /** null: hesaba düşmür */ percent: number | null; points: number | null; maxPoints: number | null };
export type GradeReport = {
  group: PersonRef & { course: string; scale: GradeScale };
  student: PersonRef;
  average: number | null;
  /** Azı 5 qiymətli şagird olanda, yoxsa null */
  groupAverage: number | null;
  /** counted: hesabda iştirak edirmi. score null: hələ nəticə yoxdur. */
  categories: { category: GradeCategory; weight: number; score: number | null; results: ReportResult[] }[];
  progress: { day: string; average: number }[];
};

export type AttentionReason = { kind: 'absent' | 'missing' | 'drop'; count: number };
export type AgendaLesson = LessonRow & { group: PersonRef };
export type TeacherToday = {
  groups: { id: string; name: string; course: string; students: number; archived: boolean }[];
  lessons: AgendaLesson[];
  toCheck: { id: string; title: string; group: PersonRef; pending: number; quiz: QuizMode | null }[];
  attention: { student: PersonRef; group: PersonRef; reasons: AttentionReason[] }[];
};
export type StudentToday = {
  groups: { id: string; name: string; course: string; archived: boolean; average: number | null; scale: GradeScale }[];
  lessons: AgendaLesson[];
  works: StudentWorkRow[];
  grades: (StudentWorkRow & { scale: GradeScale; gradedAt: string })[];
  /** Son iki həftədə buraxılan, materialı və ya yazısı olan dərslər */
  missed: MissedLesson[];
};
export type ChildOverview = PersonRef & {
  /** Video dərsin yazısına razılıq. null: hələ cavab verilməyib, yazılmır. */
  consent: boolean | null;
  groups: { id: string; name: string; course: string; archived: boolean; scale: GradeScale; average: number | null; groupAverage: number | null; absent: number; missing: number }[];
  works: StudentWorkRow[];
  lessons: AgendaLesson[];
};
