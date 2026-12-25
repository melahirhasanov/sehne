import { z } from 'zod';
import type { PersonRef } from './account.js';
import { LOCALES } from './locale.js';

/** Vaxtı uzansa da, bu qədər saatdan sonra otaq özü bağlanır. */
export const MEETING_LATE_HOURS = 3;
/** Hesabsız qonağın öz imzalı nömrəsi bu başlıqda gəlir. Ünvana yazılmır ki, tarixçədə qalmasın. */
export const GUEST_HEADER = 'x-guest';
const id = z.uuid();
const when = (message: string) => z.iso.datetime({ offset: true, error: message }).transform((value) => new Date(value).toISOString());

export const meetingInputSchema = z
  .object({ title: z.string().trim().min(2, 'Adını yaz').max(140), startsAt: when('Başlama vaxtını seç'), endsAt: when('Bitmə vaxtını seç'), everyone: z.boolean(), waiting: z.boolean(), hostIds: z.array(id).max(20) })
  .refine((meeting) => meeting.endsAt > meeting.startsAt, { path: ['endsAt'], message: 'Bitmə başlamadan sonra olmalıdır' })
  .refine((meeting) => Date.parse(meeting.endsAt) - Date.parse(meeting.startsAt) <= 12 * 3_600_000, { path: ['endsAt'], message: 'Görüş 12 saatdan uzun ola bilməz' });
export type MeetingInput = z.infer<typeof meetingInputSchema>;
export const eventRoomSchema = z.object({ on: z.boolean(), everyone: z.boolean(), waiting: z.boolean(), hostIds: z.array(id).max(20) });
export type EventRoomInput = z.infer<typeof eventRoomSchema>;
export const meetingsQuerySchema = z.object({ when: z.enum(['upcoming', 'past']).default('upcoming') });

export const meetingLangSchema = z.object({ lang: z.enum(LOCALES).default('az') });
export const meetingJoinSchema = z.object({ name: z.string().trim().max(60).default('') });
export const meetingHandSchema = z.object({ up: z.boolean() });
export const meetingChatSchema = z.object({ text: z.string().trim().min(1, 'Mesaj yaz').max(1000, 'Mesaj 1000 simvoldan qısa olmalıdır') });
export const meetingDeviceSchema = z.object({ device: z.string().regex(/^[a-z0-9]{8}$/) });
export const meetingModeSchema = z.object({ everyone: z.boolean(), waiting: z.boolean() });
export const guestActionSchema = z.object({ action: z.enum(['admit', 'remove', 'speak', 'listen', 'mute', 'lower']) });
export type GuestAction = z.infer<typeof guestActionSchema>['action'];

/** wait: aparıcı hələ açmayıb. off: video server qoşulmayıb. */
export type MeetingPhase = 'off' | 'wait' | 'open' | 'over';
export type MeetingGate = 'name' | 'waiting' | 'removed' | null;
export type MeetingMessageRow = { id: number; name: string; host: boolean; mine: boolean; text: string; at: string };
export type MeetingPerson = PersonRef & { admitted: boolean; speaker: boolean; hand: string | null };
type Base = { title: string; startsAt: string; endsAt: string; phase: MeetingPhase; everyone: boolean; /** Tədbirin sual və səsvermə səhifəsi */ stage: string | null; messages: MeetingMessageRow[]; /** Canlı xəbər otağı */ live: string };
export type GuestMeeting = Base & { gate: MeetingGate; name: string; canSpeak: boolean; canShare: boolean; hand: boolean; ticket: boolean };
export type HostMeeting = Base & { id: string; waiting: boolean; link: string; people: MeetingPerson[]; /** Vaxt keçməyib: bağlanmış otağı yenidən açmaq olar */ canOpen: boolean };
export type JoinResult = { guest: string };
export type VideoEntry = { url: string; token: string };
export type MeetingRow = { id: string; title: string; startsAt: string; endsAt: string; phase: MeetingPhase; hosts: PersonRef[]; event: PersonRef | null; link: string; everyone: boolean; waiting: boolean; guests: number };
export type EventRoom = { video: boolean; online: boolean; room: MeetingRow | null; staff: PersonRef[] };
