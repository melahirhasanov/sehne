import { z } from 'zod';
import { LOCALES } from './locale.js';

const line = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Mətn ${max} simvoldan qısa olmalıdır`);

/** Tədbirdən sonra sual və səsvermə bu qədər saat açıq qalır. */
export const LIVE_AFTER_HOURS = 12;
export const eventLiveSchema = z.object({ questionsOpen: z.boolean(), moderated: z.boolean(), certificates: z.boolean() });
export type EventLiveSettings = z.infer<typeof eventLiveSchema>;

export const QUESTION_STATUSES = ['WAITING', 'SHOWN', 'ON_SCREEN', 'ANSWERED', 'HIDDEN'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];
export const askSchema = z.object({ text: line(300, 'Sualını yaz'), name: z.string().trim().max(60).default('') });
export const questionStatusSchema = z.object({ status: z.enum(QUESTION_STATUSES) });
export const onSchema = z.object({ on: z.boolean() });

export const eventPollSchema = z.object({
  question: line(200, 'Sualı yaz'),
  options: z.array(line(100, 'Variantı yaz')).min(2, 'Ən azı 2 variant yaz').max(8, 'Ən çox 8 variant').refine((list) => new Set(list).size === list.length, 'Variantlar təkrarlanır'),
});
export type EventPollInput = z.infer<typeof eventPollSchema>;
export const pollStatusSchema = z.object({ status: z.enum(['OPEN', 'CLOSED']) });
export const pollVoteSchema = z.object({ option: z.number().int().min(0).max(7) });
export const langQuerySchema = z.object({ lang: z.enum(LOCALES).default('az') });

export type LiveQuestion = { id: string; text: string; name: string; votes: number; voted: boolean; mine: boolean; status: QuestionStatus; at: string };
/** votes: null olanda nəticə hələ gizlidir (səs verməyib və səsvermə davam edir). */
export type LivePollView = { id: string; question: string; options: { text: string; votes: number | null }[]; total: number; mine: number | null; open: boolean };
export type StageView = { title: string; slug: string; open: boolean; questionsOpen: boolean; moderated: boolean; questions: LiveQuestion[]; polls: LivePollView[] };
export type StageScreen = { title: string; url: string; qr: string; questionsOpen: boolean; question: { text: string; name: string } | null; top: { id: string; text: string; votes: number }[]; poll: LivePollView | null };
export type AdminPollRow = { id: string; question: string; options: { text: string; votes: number }[]; total: number; status: 'DRAFT' | 'OPEN' | 'CLOSED'; onScreen: boolean };
export type AdminStage = { title: string; slug: string; onSite: boolean; open: boolean; settings: EventLiveSettings; questions: LiveQuestion[]; polls: AdminPollRow[] };
/** Tamaşaçıların və moderatorun otaqları ayrıdır: hər səsdə bütün zal yenidən oxumasın. */
export const stageRoom = (slug: string) => `event:${slug}`;

// "Kimi görmək istəyirsən?"

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com'));
export const wishSchema = z.object({ name: z.string().trim().min(3, 'Ad və soyadı yaz').max(80, 'Ad 80 hərfdən qısa olmalıdır'), /** Tanınan adamın tədbiri açılanda xəbər */ email: z.union([z.literal(''), email]).default(''), lang: z.enum(LOCALES) });
export const wishVoteSchema = wishSchema.omit({ name: true });
export const WISH_STATUSES = ['WAITING', 'SHOWN', 'HIDDEN'] as const;
export type WishStatus = (typeof WISH_STATUSES)[number];
export const wishEditSchema = z.object({ name: wishSchema.shape.name, status: z.enum(WISH_STATUSES), speakerId: z.uuid().nullable() });
export type WishView = { id: string; name: string; votes: number; voted: boolean; /** Bu qonaqla elan olunmuş tədbir */ event: { slug: string; title: string; startsAt: string } | null };
export type AdminWish = { id: string; name: string; status: WishStatus; votes: number; emails: number; speaker: { id: string; name: string } | null; createdAt: string };
export type AdminWishes = { items: AdminWish[]; guests: { id: string; name: string }[] };
