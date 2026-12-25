import { z } from 'zod';

/** Sıraya bu qədər adam qalanda məktub gedir və telefonda xəbərdarlıq çıxır. */
export const NEAR_COUNT = 5;
export const SIGNING_STATES = ['WAITING', 'CALLED', 'DONE', 'SKIPPED'] as const;
export type SigningState = (typeof SIGNING_STATES)[number];
/** Socket.IO ünvanı. Hadisə məlumat daşımır, yalnız "yenidən oxu" deməkdir. */
export const LIVE_PATH = '/api/live';
export const LIVE_JOIN = 'signing:join';
export const LIVE_CHANGED = 'signing:changed';

const id = z.uuid();
const instant = z.iso.datetime({ offset: true, error: 'Vaxtı seç' });

export const signingSlotSchema = z
  .object({ id: id.optional(), startsAt: instant, endsAt: instant, capacity: z.number({ error: 'Yer sayını yaz' }).int('Tam ədəd yaz').min(1, 'Ən azı 1').max(500, 'Ən çox 500') })
  .refine((slot) => new Date(slot.endsAt) > new Date(slot.startsAt), { path: ['endsAt'], message: 'Başlamadan sonra olmalıdır' });
export type SigningSlotInput = z.infer<typeof signingSlotSchema>;

export const signingInputSchema = z.object({
  arrivedOnly: z.boolean(),
  slots: z
    .array(signingSlotSchema)
    .min(1, 'Ən azı bir vaxt əlavə et')
    .max(60, 'Ən çox 60 vaxt')
    .superRefine((slots, ctx) => {
      const order = slots.map((slot, index) => ({ index, from: Date.parse(slot.startsAt), to: Date.parse(slot.endsAt) })).sort((a, b) => a.from - b.from);
      for (let i = 1; i < order.length; i++) if (order[i]!.from < order[i - 1]!.to) ctx.addIssue({ code: 'custom', path: [order[i]!.index, 'startsAt'], message: 'Əvvəlki vaxtla üst-üstə düşür' });
    }),
});
export type SigningInput = z.infer<typeof signingInputSchema>;

/** Başlama və bitmə arasını bərabər hissələrə bölür. Tam sığmayan qalıq götürülmür. */
export function splitSlots(from: string, to: string, minutes: number, capacity: number): SigningSlotInput[] {
  const [start, end, step] = [Date.parse(from), Date.parse(to), minutes * 60_000];
  if (!(step > 0) || !(end > start)) return [];
  const count = Math.min(60, Math.floor((end - start) / step));
  return Array.from({ length: count }, (_, index) => ({ startsAt: new Date(start + index * step).toISOString(), endsAt: new Date(start + (index + 1) * step).toISOString(), capacity }));
}

/** Bir imzanın orta vaxtı: son imzaların medianı. Az məlumat varsa, vaxtın limitindən hesablanır. */
export function secondsPerPerson(recent: number[], slot: { minutes: number; capacity: number }): number {
  const sorted = recent.filter((value) => value > 0).sort((a, b) => a - b);
  const value = sorted.length >= 3 ? sorted[Math.floor(sorted.length / 2)]! : (slot.minutes * 60) / slot.capacity;
  return Math.min(900, Math.max(10, value));
}
export const waitMinutes = (ahead: number, seconds: number) => Math.max(1, Math.ceil((ahead * seconds) / 60));

export const changeSlotSchema = z.object({ slotId: id });
export const dedicationSchema = z.object({ text: z.string().trim().max(60, 'Ən çox 60 hərf') });
/** current: ekrandakı bilet. İki işçi eyni anda bassa, ikinci basış başqa adamı ötürmür. */
export const callNextSchema = z.object({ current: id.nullable(), skip: z.boolean().default(false) });
export const pauseSchema = z.object({ paused: z.boolean() });
export const bookSchema = z.object({ given: z.boolean() });

export type SlotOffer = { id: string; startsAt: string; endsAt: string; left: number };
export type SlotTime = { startsAt: string; endsAt: string };
export type SigningNow = { opened: boolean; paused: boolean; current: number | null };
/** Zaldakı böyük ekran. Ad göstərilmir, yalnız nömrələr. */
export type SigningScreen = SigningNow & { title: string; startsAt: string; next: number[] };
export type MySigning = SigningNow & {
  slug: string;
  slot: SlotTime | null;
  number: number | null;
  state: SigningState;
  /** Girişdə bilet oxudulmayıb, amma çağırılmaq üçün lazımdır */
  needsArrival: boolean;
  ahead: number;
  minutes: number | null;
  near: boolean;
  dedication: string;
  book: 'none' | 'waiting' | 'given';
};
export type AdminSigning = SigningInput & {
  enabled: boolean;
  title: string;
  slug: string;
  startsAt: string | null;
  endsAt: string | null;
  taken: Record<string, number>;
  /** Bileti olan, amma vaxt seçməyənlər */
  withoutSlot: number;
  /** Satışdakı biletlərin cəmi */
  places: number;
};
export type SigningPerson = { ticketId: string; number: number; name: string; dedication: string; slot: SlotTime; arrived: boolean; book: MySigning['book'] };
export type SigningEventRow = { id: string; title: string; startsAt: string; endsAt: string; venue: string | null; waiting: number; done: number };
export type SigningBoard = SigningNow & {
  id: string;
  slug: string;
  title: string;
  arrivedOnly: boolean;
  person: SigningPerson | null;
  next: SigningPerson[];
  /** Növbədə olub hələ girişdən keçməyənlər */
  absent: number;
  waiting: number;
  done: number;
  skipped: SigningPerson[];
  recent: SigningPerson[];
  withoutSlot: number;
};
