import { z } from 'zod';
import { type ImageRef, type MediaRow } from './events.js';
import { LOCALES, localized, localizedRequired, slugify } from './locale.js';
import { type PersonRef } from './account.js';
import type { PublicQuestion, QuestionAnswer } from './quiz.js';
import type { CertificateRules } from './certificates.js';

const email = z.string().trim().toLowerCase().max(254, 'E-poçt çox uzundur').pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com'));
export const coursePageSchema = z.object({
  visible: z.boolean(),
  slug: z.string().trim().max(80).refine((value) => value !== '' && slugify(value) === value, 'Yalnız kiçik latın hərfi, rəqəm və tire'),
  title: localizedRequired(120, 'Kursun adını yaz'), summary: localized(300), body: localized(10_000),
  program: z.array(localizedRequired(200, 'Mövzunu yaz')).max(60, 'Ən çox 60 mövzu'),
  ageFrom: z.number().int().min(3).max(99).nullable(), price: z.number({ error: 'Qiyməti yaz' }).int().min(0).max(1_000_000).nullable(), coverId: z.uuid().nullable(),
}).refine((page) => !page.visible || page.summary.az, { path: ['summary', 'az'], message: 'Saytda göstərmək üçün qısa təsvir yaz' });
export type CoursePageInput = z.infer<typeof coursePageSchema>;
export type AdminCoursePage = { name: string; page: CoursePageInput; cover: MediaRow | null; rules: CertificateRules };

export type CourseCard = { slug: string; title: string; summary: string; cover: ImageRef | null; price: number | null; ageFrom: number | null; /** Hazırda davam edən və ya başlayacaq qrup */ startsOn: string | null };
export type CoursePageData = CourseCard & { body: string; program: string[]; certificates: { pass: number; diploma: number } | null; groups: { startsOn: string; endsOn: string; schedule: { weekday: number; start: string; end: string }[]; teachers: string[] }[]; translated: boolean };

export const applicationSchema = z.object({
  name: z.string().trim().min(2, 'Ad və soyadı yaz').max(100), age: z.number({ error: 'Yaşı rəqəmlə yaz' }).int().min(3, 'Yaşı yoxla').max(99, 'Yaşı yoxla').nullable(), email,
  phone: z.string().trim().max(30).refine((value) => value.replace(/\D/g, '').length >= 7, 'Nömrəni tam yaz'), message: z.string().trim().max(1000).default(''), lang: z.enum(LOCALES),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;
export const APPLICATION_STATUSES = ['NEW', 'CONTACTED', 'ACCEPTED', 'REJECTED'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const applicationStatusSchema = z.object({ status: z.enum(['NEW', 'CONTACTED', 'REJECTED']) });
export const enrollSchema = z.object({ groupId: z.uuid('Qrupu seç') });
export type ApplicationRow = { id: string; course: PersonRef; status: ApplicationStatus; name: string; age: number | null; email: string; phone: string; message: string; locale: string; createdAt: string; groups: PersonRef[] };

// Zəif mövzular və məşq

export const WEAK_PERCENT = 70;
/** Bir-iki sualdan mövzu haqqında nəticə çıxarmırıq. */
export const TOPIC_MIN_ANSWERS = 3;
export const PRACTICE_SIZE = 8;
export type TopicRow = { topic: string; percent: number; answers: number; weak: boolean; /** Məşq üçün sual sayı */ questions: number; practiced: { answers: number; percent: number } | null };
export const practiceQuerySchema = z.object({ topic: z.string().trim().min(1).max(80) });
export const practiceAnswerSchema = z.object({ value: z.unknown() });
export type PracticeResult = { share: number; solution: { answer: QuestionAnswer; explanation: string } };
export type PracticeSet = { topic: string; questions: PublicQuestion[] };

// Nailiyyətlər. Şagirdlər bir-biri ilə müqayisə olunmur.

export const ACHIEVEMENTS = ['first_work', 'on_time_5', 'attend_5', 'attend_20', 'high_score', 'perfect_quiz', 'comeback', 'practice_20', 'certificate'] as const;
export type AchievementKey = (typeof ACHIEVEMENTS)[number];
export type Achievement = { key: AchievementKey; /** null: hələ alınmayıb */ earnedAt: string | null; now: number; goal: number };
