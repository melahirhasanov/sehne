import { z } from 'zod';
import type { EventFormat } from './events.js';
import type { MySigning, SlotOffer, SlotTime } from './signing.js';
import { DEFAULT_LOCALE, LOCALES, localized, localizedRequired } from './locale.js';

/** Alış başlayanda yer bu qədər saxlanır. */
export const HOLD_MINUTES = 10;
/** Admin təsdiqləyəndən və ya növbədən yer açılandan sonra ödəniş üçün vaxt. */
export const REVIEWED_HOURS = 24;
export const OFFER_HOURS = 12;
export const MAX_PER_ORDER = 20;

export const SALES_MODES = ['OPEN', 'APPROVAL', 'INVITE'] as const;
export type SalesMode = (typeof SALES_MODES)[number];
export const QUESTION_KINDS = ['TEXT', 'CHOICE', 'YES_NO'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
/** PENDING: yer saxlanıb, ödəniş gözlənilir. REVIEW: admin qərarı gözlənilir. */
export const ORDER_STATUSES = ['PENDING', 'REVIEW', 'PAID', 'EXPIRED', 'CANCELLED', 'REJECTED', 'REFUNDED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const REFUND_STATUSES = ['REQUESTED', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REJECTED'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export const DISCOUNT_KINDS = ['PERCENT', 'AMOUNT'] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

const id = z.uuid();
const instant = z.iso.datetime({ offset: true, error: 'Tarix və vaxtı seç' }).nullable().default(null);
const lang = z.enum(LOCALES).default(DEFAULT_LOCALE);
const page = z.coerce.number().int().min(1).max(100_000).default(1);
const search = z.string().trim().max(100).default('');
const person = z.string().trim().min(2, 'Ad və soyadı yaz').max(100, 'Ad 100 hərfdən qısa olmalıdır');
const email = z.string().trim().toLowerCase().max(254, 'E-poçt çox uzundur').pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com'));
const money = z.number({ error: 'Məbləği yaz' }).int().min(0, 'Məbləğ mənfi ola bilməz').max(100_000_00, 'Məbləğ çox böyükdür');
const invite = z.string().trim().max(64).default('');

export const questionSchema = z
  .object({ id: z.string().regex(/^[a-z0-9]{4,24}$/), label: localizedRequired(200, 'Sualı yaz'), kind: z.enum(QUESTION_KINDS), options: z.array(localizedRequired(100, 'Variantı yaz')).max(20).default([]), required: z.boolean() })
  .refine((item) => item.kind !== 'CHOICE' || item.options.length >= 2, { path: ['options'], message: 'Ən azı iki variant yaz' });
export type Question = z.infer<typeof questionSchema>;

export const ticketTypeSchema = z
  .object({
    id: id.optional(),
    name: localizedRequired(80, 'Biletin adını yaz'),
    description: localized(300),
    /** qəpik, 0 pulsuzdur */
    price: money,
    quantity: z.number({ error: 'Sayı yaz' }).int().min(0, 'Say mənfi ola bilməz').max(200_000),
    minPerOrder: z.number({ error: 'Sayı yaz' }).int().min(1, 'Ən azı 1').max(MAX_PER_ORDER, `Ən çox ${MAX_PER_ORDER}`),
    maxPerOrder: z.number({ error: 'Sayı yaz' }).int().min(1, 'Ən azı 1').max(MAX_PER_ORDER, `Ən çox ${MAX_PER_ORDER}`),
    salesFrom: instant,
    salesTo: instant,
    active: z.boolean(),
    /** İmza günündə: qiymətə kitab da daxildir */
    withBook: z.boolean().default(false),
  })
  .refine((item) => item.maxPerOrder >= item.minPerOrder, { path: ['maxPerOrder'], message: 'Ən az saydan kiçik ola bilməz' })
  .refine((item) => !item.salesFrom || !item.salesTo || new Date(item.salesTo) > new Date(item.salesFrom), { path: ['salesTo'], message: 'Satışın sonu başlanğıcdan sonra olmalıdır' });
export type TicketTypeInput = z.infer<typeof ticketTypeSchema>;

export const salesInputSchema = z.object({
  mode: z.enum(SALES_MODES),
  waitlist: z.boolean(),
  /** Tədbirə neçə saat qalana qədər geri qaytarmaq olar. null: olmaz. */
  refundHours: z.number().int().min(0, 'Saat mənfi ola bilməz').max(2160, 'Ən çox 2160 saat').nullable(),
  questions: z.array(questionSchema).max(15).refine((list) => new Set(list.map((item) => item.id)).size === list.length, 'Sualların açarı təkrarlanır'),
  types: z.array(ticketTypeSchema).max(20),
});
export type SalesInput = z.infer<typeof salesInputSchema>;

export const promoInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/, 'Latın hərfi, rəqəm və tire, 3-24 simvol'),
    /** null: bütün tədbirlər */
    eventId: id.nullable(),
    kind: z.enum(DISCOUNT_KINDS),
    /** faiz və ya qəpik */
    value: z.number({ error: 'Endirimi yaz' }).int().min(1, 'Endirimi yaz').max(100_000_00),
    maxUses: z.number().int().min(1, 'Ən azı 1').max(1_000_000).nullable(),
    endsAt: instant,
    active: z.boolean(),
  })
  .refine((item) => item.kind !== 'PERCENT' || item.value <= 100, { path: ['value'], message: 'Faiz 100-dən çox ola bilməz' });
export type PromoInput = z.infer<typeof promoInputSchema>;

const items = z
  .array(z.object({ typeId: id, quantity: z.number().int().min(1).max(MAX_PER_ORDER) }))
  .min(1, 'Ən azı bir bilet seç')
  .max(20)
  .refine((list) => new Set(list.map((item) => item.typeId)).size === list.length, 'Bilet növü təkrarlanır')
  .refine((list) => list.reduce((sum, item) => sum + item.quantity, 0) <= MAX_PER_ORDER, `Bir sifarişdə ən çox ${MAX_PER_ORDER} bilet`);
const answers = z.record(z.string().max(24), z.string().trim().max(500)).default({});
const promo = z.string().trim().toUpperCase().max(24).default('');
export const createOrderSchema = z.object({ items, name: person, email, answers, promo, invite, lang, slotId: id.nullable().default(null) });
export type CreateOrder = z.input<typeof createOrderSchema>;
export const promoCheckSchema = z.object({ items, promo: promo.pipe(z.string().min(1, 'Kodu yaz')) });
export const joinWaitlistSchema = z.object({ typeId: id, quantity: z.number().int().min(1).max(MAX_PER_ORDER), name: person, email, answers, invite, lang });
export const offerQuerySchema = z.object({ lang, invite });
export const refundRequestSchema = z.object({ ticketIds: z.array(id).min(1, 'Bilet seç').max(MAX_PER_ORDER).transform((list) => [...new Set(list)]), reason: z.string().trim().max(500).default('') });
export const transferSchema = z.object({ ticketId: id, name: person, email });

/** Sınaq kartları. Serverə yalnız ssenarinin adı gedir, nömrə brauzerdən çıxmır. */
export const DEMO_CARDS = [
  { number: '4242424242424242', scenario: 'success' },
  { number: '4000000000000002', scenario: 'declined' },
  { number: '4000000000009995', scenario: 'insufficient' },
] as const;
export type DemoScenario = (typeof DEMO_CARDS)[number]['scenario'];
export const demoSubmitSchema = z.object({ scenario: z.enum(['success', 'declined', 'insufficient']) });

export const ordersQuerySchema = z.object({ q: search, eventId: id.optional(), status: z.enum(ORDER_STATUSES).optional(), refund: z.enum(['requested']).optional(), page });
export const promosQuerySchema = z.object({ q: search, eventId: id.optional(), page });
export const reasonSchema = z.object({ reason: z.string().trim().max(500).default('') });
export const scanSchema = z.object({ code: z.string().trim().min(1).max(200), clientId: id, scannedAt: z.iso.datetime({ offset: true }).nullable().default(null) });
export const checkinSchema = z.object({ clientId: id });
export const checkinSearchSchema = z.object({ q: z.string().trim().min(2, 'Ən azı 2 hərf yaz').max(100) });

export type Discount = { kind: DiscountKind; value: number };
/** Faiz qəpiyə qədər aşağı yuvarlanır, endirim məbləği keçə bilməz. */
export function priceOrder(lines: { price: number; quantity: number }[], discount: Discount | null): { subtotal: number; discount: number; total: number } {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const off = !discount ? 0 : Math.min(subtotal, discount.kind === 'PERCENT' ? Math.floor((subtotal * discount.value) / 100) : discount.value);
  return { subtotal, discount: off, total: subtotal - off };
}
/** Ödənilən məbləği biletlərə bölür. Cəm həmişə dəqiq total-dır, ona görə hissə-hissə geri qaytarma düz çıxır. */
export function splitTotal(prices: number[], total: number): number[] {
  const subtotal = prices.reduce((sum, price) => sum + price, 0);
  let before = 0;
  return prices.map((price) => {
    const from = subtotal ? Math.floor((before * total) / subtotal) : 0;
    before += price;
    return (subtotal ? Math.floor((before * total) / subtotal) : 0) - from;
  });
}

/** Cavabı yanlış olan sualların id-ləri. Variant cavabı onun sıra nömrəsidir. */
export const wrongAnswers = (questions: { id: string; kind: QuestionKind; required: boolean; options: unknown[] }[], given: Record<string, string>): string[] =>
  questions
    .filter((question) => {
      const answer = given[question.id] ?? '';
      if (!answer) return question.required;
      if (question.kind === 'YES_NO') return answer !== 'yes' && answer !== 'no';
      return question.kind === 'CHOICE' && !(/^\d{1,2}$/.test(answer) && Number(answer) < question.options.length);
    })
    .map((question) => question.id);

export type SaleState = 'on' | 'soon' | 'ended' | 'sold_out';
export type SaleSummary = { state: SaleState | 'invite'; from: number; left: number };
export type TicketOffer = { id: string; name: string; description: string; price: number; left: number; min: number; max: number; state: SaleState; salesFrom: string | null; withBook: boolean };
export type EventOffer = {
  slug: string;
  title: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  mode: SalesMode;
  /** Dəvətli tədbirdə kod düzgündür */
  invited: boolean;
  waitlist: boolean;
  refund: string;
  refundHours: number | null;
  demo: boolean;
  questions: { id: string; label: string; kind: QuestionKind; options: string[]; required: boolean }[];
  types: TicketOffer[];
  /** İmza günü deyilsə, null */
  slots: SlotOffer[] | null;
};
export type OrderTicket = {
  id: string;
  /** Başqasına ötürüləndə alıcı kodu görmür */
  code: string | null;
  type: string;
  holder: string;
  price: number;
  transferred: boolean;
  checkedInAt: string | null;
  cancelled: boolean;
  refund: RefundStatus | null;
  number: number | null;
  dedication: string;
  withBook: boolean;
};
export type OrderView = {
  number: string;
  status: OrderStatus;
  name: string;
  email: string;
  event: { slug: string; title: string; startsAt: string; endsAt: string; venue: string | null; format: EventFormat; cancelled: boolean };
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  discount: number;
  total: number;
  isDemo: boolean;
  expiresAt: string | null;
  paidAt: string | null;
  payment: { status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; card: string | null; failure: string | null; reference: string } | null;
  canRefund: boolean;
  refundUntil: string | null;
  tickets: OrderTicket[];
  /** İmza günü. options: indi keçmək olan vaxtlar */
  signing: { slot: (SlotTime & { id: string }) | null; options: SlotOffer[] } | null;
};
export type TicketView = { event: OrderView['event'] & { address: string | null; hall: string | null }; type: string; note: string; holder: string; order: string; isDemo: boolean; cancelled: boolean; checkedInAt: string | null; qr: string; signing: MySigning | null; /** Onlayn zal var */ room: boolean; /** Sual və səsvermə açıqdır */ live: boolean; certificate: string | null };
export type DemoPayment = { amount: number; event: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; /** Boşdursa, kurs haqqıdır: qayıdış kabinetədir */ order: string; expiresAt: string | null };
export type MyOrder = { token: string; number: string; status: OrderStatus; event: string; startsAt: string; tickets: number };
export type MyTicket = { code: string; event: string; startsAt: string; type: string; holder: string };

export type AdminSales = SalesInput & { eventId: string; signing: boolean; title: string; slug: string; inviteUrl: string; hallCapacity: number | null; taken: Record<string, number>; sold: Record<string, number>; waiting: { id: string; name: string; email: string; type: string; quantity: number; createdAt: string }[] };
export type AdminPromo = PromoInput & { id: string; used: number; event: string | null };
export type AdminOrderRow = { id: string; number: string; status: OrderStatus; name: string; email: string; event: string; total: number; isDemo: boolean; tickets: number; refundRequested: boolean; createdAt: string };
export type MoneyTotals = { paid: number; refunded: number };
export type AdminOrders = { items: AdminOrderRow[]; total: number; page: number; pageSize: number; money: { real: MoneyTotals; demo: MoneyTotals } };
export type AdminOrder = {
  id: string;
  number: string;
  status: OrderStatus;
  name: string;
  email: string;
  event: { id: string; title: string; startsAt: string | null; cancelled: boolean };
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  discount: number;
  promo: string | null;
  total: number;
  isDemo: boolean;
  createdAt: string;
  expiresAt: string | null;
  answers: { label: string; answer: string }[];
  payments: { reference: string; amount: number; status: string; failure: string | null; createdAt: string }[];
  refunds: { id: string; amount: number; status: RefundStatus; reason: string; tickets: number; createdAt: string }[];
  tickets: { id: string; type: string; holder: string; email: string; price: number; cancelled: boolean; checkedInAt: string | null; refund: RefundStatus | null }[];
};

export const SCAN_RESULTS = ['ok', 'used', 'invalid', 'cancelled', 'wrong_event'] as const;
export type ScanResult = (typeof SCAN_RESULTS)[number];
export type Scan = { result: ScanResult; holder: string | null; type: string | null; at: string | null; event: string | null };
export type CheckinEvent = { id: string; title: string; startsAt: string; endsAt: string; venue: string | null; arrived: number; total: number; types: { name: string; arrived: number; total: number }[] };
export type CheckinTicket = { id: string; holder: string; type: string; order: string; checkedInAt: string | null };
