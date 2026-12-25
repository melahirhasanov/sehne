import { z } from 'zod';
import type { PersonRef } from './account.js';
import type { AttendanceStatus, GradePolicy, LessonRow, MaterialRow } from './courses.js';

/** Otaq dərsə bu qədər qalmış açılır və bitəndən bu qədər sonra özü bağlanır. */
export const ROOM_EARLY_MINUTES = 30;
export const ROOM_LATE_MINUTES = 60;
export const QR_STEP_SECONDS = 15;
export const MAX_BREAKOUTS = 10;
export const REACTIONS = ['clap', 'like', 'laugh', 'question'] as const;
export type Reaction = (typeof REACTIONS)[number];
/** Yazı bu qədər saniyədən bir hissə-hissə göndərilir: brauzer bağlansa, yalnız son hissə itir. */
export const RECORD_CHUNK_SECONDS = 5;
export const RECORD_CHUNK_MAX_BYTES = 16 * 1024 * 1024;

const id = z.uuid();
const line = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Mətn ${max} simvoldan qısa olmalıdır`);

/** device: eyni adam iki cihazdan girə bilsin deyə brauzerin təsadüfi nömrəsi. room: yalnız müəllim özü seçir. */
export const roomTokenSchema = z.object({ device: z.string().regex(/^[a-z0-9]{8}$/), room: z.number().int().min(0).max(MAX_BREAKOUTS).optional() });
export const roomSettingsSchema = z.object({ locked: z.boolean(), waiting: z.boolean(), studentShare: z.boolean(), studentDraw: z.boolean(), /** Lövhə hamının ekranında açılır */ board: z.boolean() });
export type RoomSettings = z.infer<typeof roomSettingsSchema>;
export const roomPersonSchema = z.object({ studentId: id });
export const roomMuteSchema = z.object({ studentId: id.nullable() });
/** rooms[0] birinci kiçik qrupdur. Boş siyahı hamını ümumi otağa qaytarır. */
export const breakoutsSchema = z.object({ rooms: z.array(z.array(id).max(100)).max(MAX_BREAKOUTS, `Ən çox ${MAX_BREAKOUTS} kiçik qrup`).refine((rooms) => new Set(rooms.flat()).size === rooms.flat().length, 'Şagird iki qrupdadır') });
export const roomQuizSchema = z.object({ quizId: id.nullable() });
export const pollInputSchema = z.object({ question: line(300, 'Sualı yaz'), options: z.array(line(120, 'Variantı yaz')).min(2, 'Ən azı 2 variant yaz').max(6, 'Ən çox 6 variant') });
export type PollInput = z.infer<typeof pollInputSchema>;
export const voteSchema = z.object({ option: z.number().int().min(0).max(5) });
export const handSchema = z.object({ up: z.boolean() });
export const chatSchema = z.object({ text: line(1000, 'Mesaj yaz'), room: z.number().int().min(0).max(MAX_BREAKOUTS) });
export const roomQuerySchema = z.object({ room: z.coerce.number().int().min(0).max(MAX_BREAKOUTS).default(0), after: z.coerce.number().int().min(0).default(0) });

/** Lövhənin bir elementi. Məzmunu Excalidraw yoxlayır, server yalnız ölçüyə və versiyaya baxır. */
export const boardElementSchema = z.looseObject({ id: z.string().min(1).max(60), version: z.number().int().min(0), versionNonce: z.number().int(), type: z.string().max(30), link: z.unknown().optional() });
export type BoardElement = z.infer<typeof boardElementSchema>;
export const boardInputSchema = z.object({ room: z.number().int().min(0).max(MAX_BREAKOUTS), elements: z.array(boardElementSchema).min(1).max(500) });
export type BoardChanges = { revision: number; elements: BoardElement[] };

export const qrScanSchema = z.object({ code: z.string().min(10).max(200) });
export type QrScanResult = { lesson: { id: string; topic: string; startsAt: string }; status: AttendanceStatus };
export const absenceReasonSchema = z.object({ text: line(1000, 'Səbəbi yaz') });
export const reasonAnswerSchema = z.object({ accept: z.boolean() });
export const consentSchema = z.object({ allowed: z.boolean() });
export const lessonLiveRoom = (id: string) => `lesson:${id}`;

/** ready: müəllim aça bilər. early / over: vaxtı deyil. off: video server qoşulmayıb. */
export type RoomPhase = 'off' | 'early' | 'ready' | 'open' | 'over';
/** Şagird niyə girə bilmir. null: girə bilər. */
export type RoomGate = 'waiting' | 'locked' | 'removed' | null;
export type RoomPoll = { id: string; question: string; options: { text: string; votes: number | null }[]; total: number; mine: number | null; closed: boolean };
export type RoomPerson = PersonRef & { waiting: boolean; removed: boolean; room: number; hand: string | null; online: boolean; /** Valideyn yazıya razılıq verməyib */ noConsent: boolean };
export type RoomView = {
  lesson: { id: string; topic: string; startsAt: string; endsAt: string; group: PersonRef };
  me: PersonRef;
  role: 'teacher' | 'student';
  phase: RoomPhase;
  gate: RoomGate;
  /** Şagirdin olmalı olduğu otaq: 0 ümumi, 1 və yuxarı kiçik qrup */
  room: number;
  breakouts: number;
  settings: RoomSettings;
  recording: { startedAt: string } | null;
  /** Yazı gedir və valideyn razılığı yoxdur: yalnız dinləyir. */
  listenOnly: boolean;
  quiz: PersonRef | null;
  poll: RoomPoll | null;
  hands: (PersonRef & { at: string })[];
  myHand: boolean;
  /** Yalnız müəllimə */
  people: RoomPerson[];
  quizzes: PersonRef[];
};
export type RoomEntry = { gate: Exclude<RoomGate, null> } | { gate: null; url: string; token: string; room: number };
export type ChatMessage = { id: number; author: string; mine: boolean; teacher: boolean; text: string; at: string };
export type RecordingRow = { id: string; startedAt: string; seconds: number; size: number; ready: boolean };

export type AbsenceReason = { text: string; at: string; state: 'NEW' | 'ACCEPTED' | 'DECLINED' };
export type PresenceNote = { /** Otağa birinci giriş və ya QR vaxtı */ at: string | null; minutes: number; percent: number | null; via: 'room' | 'qr' | null };
export type RosterRow = PersonRef & { status: AttendanceStatus | null; suggestion: AttendanceStatus | null; presence: PresenceNote; reason: AbsenceReason | null };
export type LessonHistory = { at: string; by: string; name: string; from: AttendanceStatus | null; to: AttendanceStatus | null };
export type StudentLesson = LessonRow & { group: PersonRef; archived: boolean; phase: RoomPhase; materials: MaterialRow[]; recordings: RecordingRow[]; reason: AbsenceReason | null; canExplain: boolean };
export type MissedLesson = { id: string; startsAt: string; topic: string; group: PersonRef; materials: number; recordings: number };
export type QrView = { url: string; svg: string; seconds: number; scanned: PersonRef[]; total: number };
export type PresenceRules = GradePolicy['presence'];
