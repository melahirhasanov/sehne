import { Inject, Injectable } from '@nestjs/common';
import type { FinanceReport, Permission, Reports, Today } from '@sehne/shared';
import writeExcelFile, { type SheetData } from 'write-excel-file/node';
import type { Actor } from '../access/actor.js';
import { GradebookService, rounded } from '../courses/gradebook.service.js';
import { az } from '../events/json.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { monthOf, monthRange } from './billing.js';

const DAY = 24 * 3_600_000;
/** Bakı UTC+4-dür, yay vaxtı yoxdur. */
const BAKU = 4 * 3_600_000;
const monthsBack = (last: string, count: number) => {
  const [year, month] = last.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, index) => new Date(Date.UTC(year, month - count + index, 1)).toISOString().slice(0, 7));
};

/** Sınaq ödənişləri real gəlirə qarışmır: hesabat həmişə yalnız birini göstərir. */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
  ) {}

  /** Admin icmalı: bu gün nə var və nə gözləyir. Hər hissə öz icazəsi ilə gəlir. */
  async today(actor: Actor): Promise<Today> {
    const can = <T>(permission: Permission, read: () => Promise<T>) => (actor.permissions.has(permission) ? read() : null);
    const day = new Date(Date.now() + BAKU).toISOString().slice(0, 10);
    const from = new Date(Date.parse(day) - BAKU);
    const to = new Date(from.getTime() + DAY);
    const range = { startsAt: { lt: to }, endsAt: { gt: from } };
    const [events, lessons, sales, students, requests, wishes, applications, review, refunds, overdue] = await Promise.all([
      can('event.read', async () => {
        const rows = await this.prisma.event.findMany({ where: { ...range, status: 'PUBLISHED', deletedAt: null }, orderBy: { startsAt: 'asc' }, select: { id: true, title: true, startsAt: true, endsAt: true, tickets: { where: { cancelledAt: null }, select: { checkedInAt: true } } } });
        return rows.map((row) => ({ id: row.id, title: az(row.title), startsAt: row.startsAt!.toISOString(), endsAt: row.endsAt!.toISOString(), tickets: row.tickets.length, arrived: row.tickets.filter((ticket) => ticket.checkedInAt).length }));
      }),
      can('journal.read', async () => {
        const rows = await this.prisma.lesson.findMany({ where: { ...range, cancelled: false }, orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true, endsAt: true, group: { select: { id: true, name: true, course: { select: { id: true, name: true } } } } } });
        return rows.map(({ id, group, startsAt, endsAt }) => ({ id, groupId: group.id, courseId: group.course.id, group: group.name, course: group.course.name, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }));
      }),
      can('finance.read', async () => {
        const rows = await this.prisma.payment.findMany({ where: { status: 'SUCCEEDED', settledAt: { gte: from, lt: to } }, select: { amount: true, isDemo: true, invoiceId: true } });
        const sum = (test: (row: (typeof rows)[number]) => boolean) => rows.filter(test).reduce((total, row) => total + row.amount, 0);
        return { tickets: sum((row) => !row.isDemo && !row.invoiceId), courses: sum((row) => !row.isDemo && !!row.invoiceId), demo: sum((row) => row.isDemo) };
      }),
      can('journal.read', async () => {
        const [active, marks] = await Promise.all([
          this.prisma.enrollment.groupBy({ by: ['studentId'], where: { leftAt: null, group: { archivedAt: null } } }),
          this.prisma.attendance.groupBy({ by: ['status'], where: { status: { not: 'EXCUSED' }, lesson: { startsAt: { gte: new Date(to.getTime() - 30 * DAY) } } }, _count: true }),
        ]);
        const total = marks.reduce((sum, row) => sum + row._count, 0);
        return { active: active.length, attendance: total ? Math.round((100 * (total - (marks.find((row) => row.status === 'ABSENT')?._count ?? 0))) / total) : null };
      }),
      can('request.manage', () => this.prisma.eventRequest.count({ where: { status: 'NEW' } })),
      can('request.manage', () => this.prisma.wish.count({ where: { status: 'WAITING' } })),
      can('course.edit', () => this.prisma.courseApplication.count({ where: { status: 'NEW' } })),
      can('order.read', () => this.prisma.order.count({ where: { status: 'REVIEW' } })),
      can('order.read', () => this.prisma.refund.count({ where: { status: 'REQUESTED' } })),
      can('finance.read', () => this.prisma.invoice.count({ where: { paidAt: null, cancelledAt: null, dueOn: { lt: new Date(day) } } })),
    ]);
    return { events, lessons, sales, students, todo: { requests, wishes, applications, review, refunds, overdue } };
  }

  async finance(month = monthOf(new Date()), demo = false): Promise<FinanceReport> {
    const months = monthsBack(month, 12);
    const since = monthRange(months[0]!).from;
    const { from, to } = monthRange(month);
    const [paid, back, debts, orders, invoices, lessons, other] = await Promise.all([
      this.prisma.$queryRaw<{ month: string; course: boolean; sum: bigint }[]>`
        SELECT to_char("settledAt" AT TIME ZONE 'Asia/Baku', 'YYYY-MM') AS month, "invoiceId" IS NOT NULL AS course, sum("amount") AS sum FROM "Payment"
        WHERE "status" = 'SUCCEEDED' AND "isDemo" = ${demo} AND "settledAt" >= ${since} AND "settledAt" < ${to} GROUP BY 1, 2`,
      this.prisma.$queryRaw<{ month: string; sum: bigint }[]>`
        SELECT to_char("settledAt" AT TIME ZONE 'Asia/Baku', 'YYYY-MM') AS month, sum("amount") AS sum FROM "Refund"
        WHERE "status" = 'SUCCEEDED' AND "isDemo" = ${demo} AND "settledAt" >= ${since} AND "settledAt" < ${to} GROUP BY 1`,
      this.prisma.invoice.findMany({ where: { paidAt: null, cancelledAt: null, dueOn: { lt: new Date(new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)) } }, select: { studentId: true, amount: true } }),
      this.prisma.payment.findMany({ where: { status: 'SUCCEEDED', isDemo: demo, orderId: { not: null }, settledAt: { gte: from, lt: to } }, select: { amount: true, order: { select: { event: { select: { id: true, title: true } }, items: { select: { quantity: true } } } } } }),
      this.prisma.invoice.findMany({ where: { period: month, cancelledAt: null }, include: { group: { include: { course: true } }, payments: { where: { status: 'SUCCEEDED', isDemo: demo }, take: 1 } } }),
      this.prisma.lesson.findMany({ where: { cancelled: false, startsAt: { gte: from, lt: to }, endsAt: { lt: new Date() }, group: { teachers: { some: { lessonFee: { gt: 0 } } } } }, select: { group: { select: { teachers: { where: { lessonFee: { gt: 0 } }, include: { teacher: { select: { id: true, name: true } } } } } } } }),
      this.prisma.payment.count({ where: { status: 'SUCCEEDED', isDemo: !demo } }),
    ]);
    const sum = (key: string, course: boolean) => Number(paid.find((row) => row.month === key && row.course === course)?.sum ?? 0);
    const rows = months.map((key) => ({ month: key, tickets: sum(key, false), courses: sum(key, true), refunds: Number(back.find((row) => row.month === key)?.sum ?? 0) }));

    const events = new Map<string, FinanceReport['events'][number]>();
    for (const { amount, order } of orders) {
      const { id, title } = order!.event;
      const row = events.get(id) ?? { id, title: az(title), tickets: 0, amount: 0 };
      events.set(id, { ...row, tickets: row.tickets + order!.items.reduce((count, item) => count + item.quantity, 0), amount: row.amount + amount });
    }
    const groups = new Map<string, FinanceReport['groups'][number]>();
    for (const { group, amount, payments } of invoices) {
      const row = groups.get(group.id) ?? { id: group.id, name: group.name, course: group.course.name, billed: 0, paid: 0 };
      groups.set(group.id, { ...row, billed: row.billed + amount, paid: row.paid + (payments.length ? amount : 0) });
    }
    const teachers = new Map<string, FinanceReport['teachers'][number]>();
    for (const { group } of lessons)
      for (const { teacher, lessonFee } of group.teachers) {
        const row = teachers.get(teacher.id) ?? { ...teacher, lessons: 0, amount: 0 };
        teachers.set(teacher.id, { ...row, lessons: row.lessons + 1, amount: row.amount + lessonFee });
      }
    const { tickets, courses, refunds } = rows.at(-1)!;
    return {
      month, demo, months: rows, tickets, courses, refunds,
      debt: { total: debts.reduce((total, row) => total + row.amount, 0), students: new Set(debts.map((row) => row.studentId)).size },
      events: [...events.values()].sort((a, b) => b.amount - a.amount),
      groups: [...groups.values()].sort((a, b) => a.course.localeCompare(b.course, 'az') || a.name.localeCompare(b.name, 'az')),
      teachers: [...teachers.values()].sort((a, b) => a.name.localeCompare(b.name, 'az')),
      other: other > 0,
    };
  }

  async financeXlsx(month: string | undefined, demo: boolean): Promise<Buffer> {
    const report = await this.finance(month, demo);
    const azn = (value: number) => ({ value: value / 100, type: Number, format: '#,##0.00' });
    return book([
      ['Aylar', ['Ay', 'Biletlər, ₼', 'Kurslar, ₼', 'Qaytarılan, ₼', 'Xalis, ₼'], report.months.map((row) => [row.month, azn(row.tickets), azn(row.courses), azn(row.refunds), azn(row.tickets + row.courses - row.refunds)])],
      [`Tədbirlər ${report.month}`, ['Tədbir', 'Bilet', 'Məbləğ, ₼'], report.events.map((row) => [row.title, row.tickets, azn(row.amount)])],
      [`Qruplar ${report.month}`, ['Kurs', 'Qrup', 'Hesablanıb, ₼', 'Ödənilib, ₼'], report.groups.map((row) => [row.course, row.name, azn(row.billed), azn(row.paid)])],
      [`Müəllimlər ${report.month}`, ['Müəllim', 'Dərs', 'Məbləğ, ₼'], report.teachers.map((row) => [row.name, row.lessons, azn(row.amount)])],
    ]);
  }

  /** Null: işçinin bu hissəyə icazəsi yoxdur. */
  async activity(): Promise<Reports> {
    const events = await this.prisma.event.findMany({ where: { deletedAt: null, status: 'PUBLISHED', startsAt: { not: null } }, include: { ticketTypes: { select: { quantity: true } }, _count: { select: { questions: true } }, tickets: { where: { cancelledAt: null }, select: { checkedInAt: true, joinedAt: true, certificate: { select: { id: true } } } } }, orderBy: { startsAt: 'desc' }, take: 100 });
    const groups = await this.prisma.courseGroup.findMany({ where: { archivedAt: null }, select: { id: true }, orderBy: [{ course: { name: 'asc' } }, { name: 'asc' }], take: 200 });
    const books = [];
    for (const { id } of groups) books.push(await this.gradebook.load(id));
    return {
      events: events.map((row) => ({ id: row.id, title: az(row.title), startsAt: row.startsAt!.toISOString(), capacity: row.ticketTypes.reduce((sum, type) => sum + type.quantity, 0), sold: row.tickets.length, came: row.tickets.filter((ticket) => ticket.checkedInAt || ticket.joinedAt).length, questions: row._count.questions, certificates: row.tickets.filter((ticket) => ticket.certificate).length })),
      groups: books.map(({ group, students, average }) => {
        const marks = students.flatMap((item) => item.attendance).filter((item) => item.status !== 'EXCUSED');
        return { id: group.id, name: group.name, course: group.course.name, students: students.length, average: rounded(average), attendance: marks.length ? Math.round((marks.filter((item) => item.status !== 'ABSENT').length / marks.length) * 100) : null, lessons: group.lessons.length, missing: students.reduce((sum, item) => sum + item.works.filter(({ cell }) => cell.state === 'missing').length, 0) };
      }),
    };
  }
  async activityXlsx(): Promise<Buffer> {
    const { events, groups } = await this.activity();
    return book([
      ['Tədbirlər', ['Tədbir', 'Tarix', 'Yer', 'Bilet', 'Gələn', 'Sual', 'Sertifikat'], events.map((row) => [row.title, row.startsAt.slice(0, 10), row.capacity, row.sold, row.came, row.questions, row.certificates])],
      ['Qruplar', ['Kurs', 'Qrup', 'Şagird', 'Ortalama, %', 'Davamiyyət, %', 'Keçilən dərs', 'Verilməyən iş'], groups.map((row) => [row.course, row.name, row.students, row.average, row.attendance, row.lessons, row.missing])],
    ]);
  }
}

type Value = string | number | null | { value: number; type: NumberConstructor; format: string };
function book(sheets: [name: string, head: string[], rows: Value[][]][]): Promise<Buffer> {
  return writeExcelFile(
    sheets.map(([sheet, head, rows]) => ({
      sheet,
      data: [head.map((value) => ({ value, type: String, fontWeight: 'bold' as const })), ...rows.map((row) => row.map((cell) => (cell === null || typeof cell === 'object' ? cell : typeof cell === 'number' ? { value: cell, type: Number } : { value: cell, type: String })))] as SheetData,
      columns: head.map((_, index) => ({ width: index ? 18 : 34 })),
      stickyRowsCount: 1,
    })),
  ).toBuffer();
}
