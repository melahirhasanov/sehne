import { z } from 'zod';
import { DEFAULT_LOCALE, LOCALES } from './locale.js';

export const REQUEST_STATUSES = ['NEW', 'TALKING', 'AGREED', 'CLOSED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const REQUEST_SERVICES = ['VENUE', 'SOUND_LIGHT', 'DECOR', 'PHOTO_VIDEO', 'FOOD', 'HOST', 'TRANSLATION'] as const;
export type RequestService = (typeof REQUEST_SERVICES)[number];
/** Manat */
export const REQUEST_BUDGETS = ['UNDER_1000', 'FROM_1000', 'FROM_5000', 'FROM_15000', 'UNKNOWN'] as const;
export type RequestBudget = (typeof REQUEST_BUDGETS)[number];

/** Bakı günü. */
const today = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
export const eventRequestSchema = z.object({
  typeId: z.uuid('Tədbir tipini seç'),
  day: z.iso.date('Tarixi seç').refine((day) => day >= today(), 'Tarix keçib').nullable(),
  guests: z.number({ error: 'Təxmini sayı yaz' }).int('Tam ədəd yaz').min(1, 'Təxmini sayı yaz').max(100_000, 'Say çox böyükdür'),
  budget: z.enum(REQUEST_BUDGETS, 'Büdcəni seç'),
  wantedGuest: z.string().trim().max(200).default(''),
  services: z.array(z.enum(REQUEST_SERVICES)).max(REQUEST_SERVICES.length).transform((list) => REQUEST_SERVICES.filter((item) => list.includes(item))),
  message: z.string().trim().max(2000).default(''),
  name: z.string().trim().min(2, 'Ad və soyadı yaz').max(100),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com')),
  phone: z.string().trim().regex(/^\+?[\d\s()-]{7,20}$/, 'Telefonu tam yaz, məsələn +994 50 123 45 67'),
  lang: z.enum(LOCALES).default(DEFAULT_LOCALE),
});
export type EventRequestInput = z.input<typeof eventRequestSchema>;
export const requestStatusSchema = z.object({ status: z.enum(REQUEST_STATUSES) });
export const requestNoteSchema = z.object({ text: z.string().trim().min(1, 'Qeydi yaz').max(2000) });
export const requestsQuerySchema = z.object({ q: z.string().trim().max(100).default('') });

export type RequestCard = { id: string; status: RequestStatus; name: string; type: string | null; day: string | null; guests: number; budget: RequestBudget; wantedGuest: string; createdAt: string };
export type RequestBoard = Record<RequestStatus, { total: number; items: RequestCard[] }>;
export type AdminRequest = RequestCard & { email: string; phone: string; services: RequestService[]; message: string; locale: string; notes: { id: string; author: string | null; text: string; at: string }[] };
