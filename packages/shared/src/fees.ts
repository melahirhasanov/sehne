import { z } from 'zod';
import type { PersonRef } from './account.js';

const money = z.number({ error: 'Məbləği yaz' }).int('Məbləği yoxla').min(0, 'Məbləğ mənfi olmur').max(1_000_000, 'Məbləğ çox böyükdür');
export const groupFeeSchema = z.object({
  /** null: qrup pulsuzdur, hesab yaranmır */
  monthlyFee: money.min(100, 'Ən azı 1 manat').nullable(),
  feeDay: z.number({ error: 'Günü yaz' }).int().min(1, '1 ilə 28 arasında').max(28, '1 ilə 28 arasında'),
  students: z.array(z.object({ id: z.uuid(), fee: money.nullable() })).max(500),
  teachers: z.array(z.object({ id: z.uuid(), lessonFee: money })).max(20),
});
export type GroupFeeInput = z.infer<typeof groupFeeSchema>;
export type GroupFee = { group: PersonRef; monthlyFee: number | null; feeDay: number; students: (PersonRef & { fee: number | null })[]; teachers: (PersonRef & { lessonFee: number })[] };

export const INVOICE_STATES = ['open', 'overdue', 'paid', 'cancelled'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];
export type InvoiceRow = { id: string; number: string; student: PersonRef; group: PersonRef; course: string; period: string; amount: number; dueOn: string; state: InvoiceState; paidAt: string | null; method: 'online' | 'cash' | null; demo: boolean };
export const invoicesQuerySchema = z.object({ state: z.enum(INVOICE_STATES).optional(), q: z.string().trim().max(100).default(''), groupId: z.uuid().optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });
export type InvoicePage = { items: InvoiceRow[]; total: number; page: number; pageSize: number; debt: number };
export type MyInvoices = { items: InvoiceRow[]; debt: number };

const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, 'Ayı seç');
export const financeQuerySchema = z.object({ month: month.optional(), demo: z.enum(['0', '1']).default('0').transform((value) => value === '1') });
export type FinanceReport = {
  month: string;
  demo: boolean;
  /** Son 12 ay, köhnədən təzəyə */
  months: { month: string; tickets: number; courses: number; refunds: number }[];
  tickets: number;
  courses: number;
  refunds: number;
  debt: { total: number; students: number };
  events: { id: string; title: string; tickets: number; amount: number }[];
  groups: { id: string; name: string; course: string; billed: number; paid: number }[];
  teachers: { id: string; name: string; lessons: number; amount: number }[];
  /** Digər rejimdə pul hərəkəti var */
  other: boolean;
};

export type EventReportRow = { id: string; title: string; startsAt: string; capacity: number; sold: number; came: number; questions: number; certificates: number };
export type CourseReportRow = { id: string; name: string; course: string; students: number; average: number | null; attendance: number | null; lessons: number; missing: number };
/** Admin icmalı. Baxmağa icazə olmayan hissə null gəlir. */
export type Today = {
  events: { id: string; title: string; startsAt: string; endsAt: string; tickets: number; arrived: number }[] | null;
  lessons: { id: string; groupId: string; courseId: string; group: string; course: string; startsAt: string; endsAt: string }[] | null;
  /** Bu gün gələn pul. Sınaq ödənişləri ayrıdır. */
  sales: { tickets: number; courses: number; demo: number } | null;
  students: { active: number; attendance: number | null } | null;
  todo: { requests: number | null; wishes: number | null; applications: number | null; review: number | null; refunds: number | null; overdue: number | null };
};
export type Reports = { events: EventReportRow[]; groups: CourseReportRow[] };
