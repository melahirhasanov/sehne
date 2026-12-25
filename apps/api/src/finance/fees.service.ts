import { Inject, Injectable } from '@nestjs/common';
import { formatAzn, type GroupFee, type GroupFeeInput, type InvoicePage, type InvoiceRow, type invoicesQuerySchema, type InvoiceState, type MyInvoices } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { byName, PERSON } from '../courses/gradebook.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { notify, parentsOf } from '../notices/notify.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { invoiceNumber, paymentRef } from '../tickets/codes.js';
import { lockInvoice, PaymentsService } from '../tickets/payments.service.js';
import { bakuDate, dueDay, monthAmount, monthOf, monthRange } from './billing.js';

const PAGE_SIZE = 30;
const EVERY = 60_000;
const DAY = 86_400_000;
const CASH = 'CASH';
const WITH = { student: PERSON, group: { include: { course: true } }, payments: { where: { status: 'SUCCEEDED' }, orderBy: { settledAt: 'desc' }, take: 1 } } satisfies Prisma.InvoiceInclude;
type Row = Prisma.InvoiceGetPayload<{ include: typeof WITH }>;
const today = () => new Date(bakuDate(new Date()));

const stateOf = (row: { paidAt: Date | null; cancelledAt: Date | null; dueOn: Date }): InvoiceState => (row.cancelledAt ? 'cancelled' : row.paidAt ? 'paid' : row.dueOn < today() ? 'overdue' : 'open');
const WHERE: Record<InvoiceState, () => Prisma.InvoiceWhereInput> = {
  open: () => ({ paidAt: null, cancelledAt: null, dueOn: { gte: today() } }),
  overdue: () => ({ paidAt: null, cancelledAt: null, dueOn: { lt: today() } }),
  paid: () => ({ paidAt: { not: null }, cancelledAt: null }),
  cancelled: () => ({ cancelledAt: { not: null } }),
};
export const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const monthName = (period: string) => `${MONTHS[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`;
const dayName = (date: Date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
const invoiceRow = (row: Row): InvoiceRow => {
  const payment = row.payments[0];
  return { id: row.id, number: row.number, student: row.student, group: { id: row.group.id, name: row.group.name }, course: row.group.course.name, period: row.period, amount: row.amount, dueOn: row.dueOn.toISOString().slice(0, 10), state: stateOf(row), paidAt: row.paidAt?.toISOString() ?? null, method: payment ? (payment.provider === CASH ? 'cash' : 'online') : null, demo: payment?.isDemo ?? false };
};

/** Kurs haqqı: aylıq hesablar, onlayn və nağd ödəniş. */
@Injectable()
export class FeesService {
  private checkedAt = 0;
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // Şagird və valideyn

  private family(actor: Actor): Prisma.InvoiceWhereInput {
    return { OR: [{ studentId: actor.id }, { student: { parents: { some: { parentId: actor.id } } } }] };
  }
  async mine(actor: Actor): Promise<MyInvoices> {
    const rows = await this.prisma.invoice.findMany({ where: { ...this.family(actor), cancelledAt: null }, include: WITH, orderBy: [{ paidAt: { sort: 'desc', nulls: 'first' } }, { dueOn: 'asc' }], take: 200 });
    return { items: rows.map(invoiceRow), debt: rows.filter((row) => !row.paidAt).reduce((sum, row) => sum + row.amount, 0) };
  }
  async pay(actor: Actor, id: string): Promise<{ url: string }> {
    if (!(await this.prisma.invoice.count({ where: { AND: [{ id }, this.family(actor)] } }))) throw notFound();
    return { url: await this.payments.startInvoice(id) };
  }

  // Admin

  async fee(groupId: string): Promise<GroupFee> {
    const group = await this.prisma.courseGroup.findUnique({ where: { id: groupId }, include: { course: true, enrollments: { where: { leftAt: null }, include: { student: PERSON } }, teachers: { include: { teacher: PERSON } } } });
    if (!group) throw notFound();
    return { group: { id: group.id, name: `${group.course.name}, ${group.name}` }, monthlyFee: group.monthlyFee, feeDay: group.feeDay, students: group.enrollments.map((item) => ({ ...item.student, fee: item.fee })).sort(byName), teachers: group.teachers.map((item) => ({ ...item.teacher, lessonFee: item.lessonFee })).sort(byName) };
  }
  /** Artıq yaranmış hesablar dəyişmir: yeni məbləğ növbəti aydan işləyir. */
  async setFee(actor: Actor, groupId: string, input: GroupFeeInput) {
    const before = await this.fee(groupId);
    await this.prisma.$transaction(async (tx) => {
      await tx.courseGroup.update({ where: { id: groupId }, data: { monthlyFee: input.monthlyFee, feeDay: input.feeDay } });
      for (const { id, fee } of input.students) await tx.enrollment.updateMany({ where: { groupId, studentId: id }, data: { fee } });
      for (const { id, lessonFee } of input.teachers) await tx.groupTeacher.updateMany({ where: { groupId, teacherId: id }, data: { lessonFee } });
      await this.audit.write({ action: 'fee.changed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: groupId }, before: { monthlyFee: before.monthlyFee, feeDay: before.feeDay, special: before.students.filter((item) => item.fee !== null).map((item) => `${item.name}: ${item.fee}`) }, after: { monthlyFee: input.monthlyFee, feeDay: input.feeDay, special: input.students.filter((item) => item.fee !== null).map((item) => `${before.students.find((row) => row.id === item.id)?.name ?? ''}: ${item.fee}`) } }, tx);
    });
    await this.bill(new Date(), groupId);
  }

  async list({ state, q, groupId, page }: z.output<typeof invoicesQuerySchema>): Promise<InvoicePage> {
    const where: Prisma.InvoiceWhereInput = { AND: [state ? WHERE[state]() : {}, groupId ? { groupId } : {}, ...q.split(/\s+/).filter(Boolean).slice(0, 5).map((word) => ({ OR: [{ number: { contains: word, mode: 'insensitive' as const } }, { student: { name: { contains: word, mode: 'insensitive' as const } } }, { student: { email: { contains: word, mode: 'insensitive' as const } } }, { group: { name: { contains: word, mode: 'insensitive' as const } } }] }))] };
    const [rows, total, debt] = await Promise.all([
      this.prisma.invoice.findMany({ where, include: WITH, orderBy: [{ dueOn: 'desc' }, { id: 'desc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.invoice.count({ where }),
      this.prisma.invoice.aggregate({ where: { paidAt: null, cancelledAt: null }, _sum: { amount: true } }),
    ]);
    return { items: rows.map(invoiceRow), total, page, pageSize: PAGE_SIZE, debt: debt._sum.amount ?? 0 };
  }

  private async open(tx: Prisma.TransactionClient, id: string) {
    const invoice = await lockInvoice(tx, id);
    if (!invoice) throw notFound();
    if (invoice.paidAt || invoice.cancelledAt) throw fail(409, 'INVOICE_CLOSED', 'Bu hesab artıq bağlanıb');
    return invoice;
  }
  /** Nağd və ya köçürmə. Sınaq rejimində də real pul sayılır, çünki onu admin özü qəbul edib. */
  async cash(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await this.open(tx, id);
      const now = new Date();
      await tx.payment.create({ data: { invoiceId: id, provider: CASH, ref: paymentRef(), amount: invoice.amount, status: 'SUCCEEDED', isDemo: false, settledAt: now } });
      await tx.invoice.update({ where: { id }, data: { paidAt: now } });
      await this.audit.write({ action: 'invoice.cash', actorId: actor.id, ip: actor.ip, target: { type: 'invoice', id }, before: { name: invoice.number }, after: { amount: invoice.amount } }, tx);
    });
  }
  async cancel(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await this.open(tx, id);
      await tx.invoice.update({ where: { id }, data: { cancelledAt: new Date() } });
      await this.audit.write({ action: 'invoice.cancelled', actorId: actor.id, ip: actor.ip, target: { type: 'invoice', id }, before: { name: invoice.number, amount: invoice.amount } }, tx);
    });
  }
  async refund(actor: Actor, id: string) {
    const refund = await this.prisma.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, id);
      const payment = invoice?.paidAt && !invoice.cancelledAt ? await tx.payment.findFirst({ where: { invoiceId: id, status: 'SUCCEEDED', refunds: { none: {} } }, orderBy: { settledAt: 'desc' } }) : null;
      if (!invoice) throw notFound();
      if (!payment) throw fail(409, 'NOT_PAID', 'Bu hesab ödənilməyib');
      const cash = payment.provider === CASH;
      const row = await tx.refund.create({ data: { paymentId: payment.id, amount: payment.amount, status: cash ? 'SUCCEEDED' : 'REQUESTED', settledAt: cash ? new Date() : null, reason: 'Kurs haqqı qaytarıldı', isDemo: payment.isDemo } });
      await tx.invoice.update({ where: { id }, data: { cancelledAt: new Date() } });
      await this.audit.write({ action: 'invoice.refunded', actorId: actor.id, ip: actor.ip, target: { type: 'invoice', id }, before: { name: invoice.number }, after: { amount: payment.amount } }, tx);
      return cash ? null : row.id;
    });
    if (refund && (await this.payments.refund(refund)) === 'FAILED') throw fail(502, 'REFUND_FAILED', 'Bank qaytarmanı qəbul etmədi. Ödənişi bankın panelində yoxla');
  }

  // Fon işi

  async sweep(now = new Date(), force = false) {
    if (!force && now.getTime() - this.checkedAt < EVERY) return;
    this.checkedAt = now.getTime();
    await this.bill(now);
    await this.remind(now);
  }

  /** Bu ayın hesabları. Cədvəldə (qrup, şagird, ay) unikaldır, ona görə iki dəfə yaranmır. */
  async bill(now = new Date(), groupId?: string) {
    const month = monthOf(now);
    const day = bakuDate(now);
    const { from, to } = monthRange(month);
    const groups = await this.prisma.courseGroup.findMany({
      where: { id: groupId, archivedAt: null, startsOn: { lt: to }, endsOn: { gte: new Date(day) }, OR: [{ monthlyFee: { not: null } }, { enrollments: { some: { leftAt: null, fee: { gt: 0 } } } }] },
      include: { rules: true, enrollments: { where: { leftAt: null, student: { blockedAt: null, invoices: { none: { period: month, groupId } } } } }, invoices: { where: { period: month }, select: { studentId: true } }, lessons: { where: { startsAt: { gte: from, lt: to } }, select: { startsAt: true } } },
    });
    for (const group of groups) {
      const billed = new Set(group.invoices.map((item) => item.studentId));
      for (const { studentId, joinedAt, fee } of group.enrollments) {
        if (billed.has(studentId)) continue;
        // Qoşulduğu gün keçirilən dərs də onun dərsidir.
        const own = group.lessons.filter((lesson) => bakuDate(lesson.startsAt) >= bakuDate(joinedAt)).length;
        const amount = monthAmount(fee ?? group.monthlyFee ?? 0, own, group.rules.length, group.lessons.length);
        if (!amount) continue;
        const dueOn = new Date(dueDay(month, group.feeDay, day, group.startsOn.toISOString().slice(0, 10)));
        const [invoice] = await this.prisma.invoice.createManyAndReturn({ data: { number: invoiceNumber(), studentId, groupId: group.id, period: month, amount, dueOn }, skipDuplicates: true });
        if (invoice) await this.tell(invoice.id, `invoice:${invoice.id}`, 'invoice');
      }
    }
  }
  private async remind(now: Date) {
    const day = new Date(bakuDate(now));
    const rows = await this.prisma.invoice.findMany({ where: { paidAt: null, cancelledAt: null, dueOn: { gte: new Date(day.getTime() - 30 * DAY), lte: new Date(day.getTime() + 2 * DAY) }, createdAt: { lt: new Date(now.getTime() - 2 * DAY) } }, select: { id: true, dueOn: true } });
    for (const { id, dueOn } of rows) await (dueOn < day ? this.tell(id, `invoice:late:${id}`, 'invoice_late') : this.tell(id, `invoice:soon:${id}`, 'invoice'));
  }
  private async tell(id: string, key: string, kind: 'invoice' | 'invoice_late') {
    const row = await this.prisma.invoice.findUniqueOrThrow({ where: { id }, include: WITH });
    const people = [row.studentId, ...(await parentsOf(this.prisma, row.studentId))];
    await notify(this.prisma, people, { kind, key, title: kind === 'invoice' ? `Kurs haqqı: ${monthName(row.period)}` : `Ödəniş gecikir: ${monthName(row.period)}`, text: `${row.student.name}, ${row.group.course.name}. Məbləğ ${formatAzn(row.amount)}, son gün ${dayName(row.dueOn)}.`, href: '/odenisler' });
  }
}
