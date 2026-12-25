import { Inject, Injectable } from '@nestjs/common';
import { type CertificateKind, type CertificateRules, type CertificateView, CERTIFICATE_CODE, certificateFor, type EventCertificates, type GroupCertificates, type Locale, type Localized, type MyCertificate, pick } from '@sehne/shared';
import { toString as qrSvg } from 'qrcode';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { GradebookService } from '../courses/gradebook.service.js';
import { read, text } from '../events/json.js';
import type { Certificate, Prisma } from '../generated/prisma/client.js';
import { notify, parentsOf } from '../notices/notify.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../site/settings.service.js';
import { certificateCode } from '../tickets/codes.js';
import { sitePath } from '../tickets/links.js';
import { certificatePdf } from './certificate-pdf.js';

type Detail = { from: string; to: string; hours: number | null; percent: number | null };
const same = (name: string): Localized => ({ az: name, ru: '', en: '' });
const BATCH = 200;

/** Sənədlərin hamısı buradan verilir. Kağızdakı nömrə hər kəsə açıq səhifədə yoxlanılır. */
@Injectable()
export class CertificatesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(GradebookService) private readonly gradebook: GradebookService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  // Hamıya açıq

  private async byCode(code: string) {
    const row = CERTIFICATE_CODE.test(code) ? await this.prisma.certificate.findUnique({ where: { code } }) : null;
    if (!row) throw notFound();
    return row;
  }
  private url = (code: string, locale: Locale) => `${this.env.WEB_ORIGIN}${sitePath(locale, `/sertifikat/${code}`)}`;

  async view(code: string, locale: Locale): Promise<CertificateView> {
    const row = await this.byCode(code);
    const { from, to, hours, percent } = read<Detail>(row.detail);
    const svg = await qrSvg(this.url(code, locale), { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
    return { code, kind: row.kind, name: row.name, title: text(row.title, locale), from, to, hours, percent, issuedAt: row.issuedAt.toISOString(), revoked: row.revokedAt?.toISOString() ?? null, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
  }

  /** Ləğv olunmuş sənədin faylı verilmir. */
  async pdf(code: string, locale: Locale): Promise<Buffer> {
    const row = await this.byCode(code);
    if (row.revokedAt) throw fail(409, 'CERTIFICATE_REVOKED', 'Bu sənəd ləğv olunub');
    return this.render(row, locale);
  }
  private async render(row: Certificate, locale: Locale) {
    const { signer } = await this.settings.get('site');
    return certificatePdf({ ...read<Detail>(row.detail), kind: row.kind, code: row.code, name: row.name, title: text(row.title, locale), issuedAt: row.issuedAt.toISOString(), signer: { name: signer.name, role: pick(signer.role, locale) }, url: this.url(row.code, locale), locale, revoked: false });
  }

  /** Öz və övladlarının sənədləri: kurs hesaba, tədbir biletin e-poçtuna bağlıdır. */
  async mine(user: { id: string; email: string }): Promise<MyCertificate[]> {
    const rows = await this.prisma.certificate.findMany({ where: { revokedAt: null, OR: [{ studentId: user.id }, { student: { parents: { some: { parentId: user.id } } } }, { ticket: { holderEmail: user.email } }] }, orderBy: { issuedAt: 'desc' }, take: 100 });
    return rows.map((row) => ({ code: row.code, kind: row.kind, title: text(row.title, 'az'), name: row.name, percent: read<Detail>(row.detail).percent, issuedAt: row.issuedAt.toISOString() }));
  }

  /** Məktub üçün. Məktub gedənə qədər ləğv olunubsa, null. */
  async letter(id: string) {
    const row = await this.prisma.certificate.findUnique({ where: { id }, include: { ticket: true, student: true } });
    const to = row?.ticket?.holderEmail ?? row?.student?.email;
    if (!row || row.revokedAt || !to) return null;
    const locale = row.locale as Locale;
    return { to, locale, kind: row.kind, name: row.name, title: text(row.title, locale), url: this.url(row.code, locale), code: row.code, pdf: await this.render(row, locale) };
  }

  // Tədbir

  async event(eventId: string): Promise<EventCertificates> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { live: true } });
    if (!event) throw notFound();
    const [visitors, issued] = await Promise.all([this.prisma.ticket.count({ where: { eventId, ...CAME } }), this.prisma.certificate.count({ where: { ticket: { eventId }, revokedAt: null } })]);
    return { enabled: event.live?.certificates ?? false, ended: event.endsAt !== null && event.endsAt < new Date(), visitors, issued };
  }

  /** Bitmiş tədbirin gələn iştirakçılarına sənəd yaradır. Təkrar işləsə, ikinci sənəd yaranmır. */
  async sweep() {
    const tickets = await this.prisma.ticket.findMany({
      where: { ...CAME, certificate: null, event: { status: 'PUBLISHED', deletedAt: null, endsAt: { lt: new Date() }, live: { is: { certificates: true } } } },
      include: { event: true, order: { select: { locale: true } } },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    for (const ticket of tickets) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${ticket.id}::uuid FOR UPDATE`;
        if (await tx.certificate.count({ where: { ticketId: ticket.id } })) return;
        const { event } = ticket;
        const row = await tx.certificate.create({
          data: { code: certificateCode(), kind: 'EVENT', name: ticket.holderName, title: event.title as object, detail: { from: event.startsAt!.toISOString(), to: event.endsAt!.toISOString(), hours: null, percent: null } satisfies Detail, locale: ticket.order.locale, ticketId: ticket.id },
        });
        await tx.mailJob.create({ data: { kind: 'certificate', data: { certificateId: row.id } } });
      });
    }
  }

  // Kurs

  async rules(courseId: string): Promise<CertificateRules> {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { certificates: true, passPercent: true, diplomaPercent: true } });
    if (!course) throw notFound();
    return course;
  }
  async setRules(actor: Actor, courseId: string, rules: CertificateRules) {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.rules(courseId);
      await tx.course.update({ where: { id: courseId }, data: rules });
      await this.audit.write({ action: 'certificate.rules', actorId: actor.id, ip: actor.ip, target: { type: 'course', id: courseId }, before, after: rules }, tx);
    });
  }

  private async load(groupId: string) {
    const book = await this.gradebook.load(groupId);
    const { course } = book.group;
    const rules: CertificateRules = { certificates: course.certificates, passPercent: course.passPercent, diplomaPercent: course.diplomaPercent };
    // Kağızda tam ədəd yazılır, ona görə qərar da tam ədədlə verilir: "85" yazılıbsa, diplomdur.
    const rows = book.students.map((item) => {
      const average = item.average === null ? null : Math.round(item.average);
      return { ...item.student, average, unchecked: item.works.filter(({ cell }) => cell.state === 'pending').length, suggested: certificateFor(average, rules) };
    });
    const ended = book.group.endsOn.getTime() + 86_400_000 - 4 * 3_600_000 <= Date.now();
    return { group: book.group, rules, rows, ended };
  }

  async group(groupId: string): Promise<GroupCertificates> {
    const { group, rules, rows, ended } = await this.load(groupId);
    const issued = new Map((await this.prisma.certificate.findMany({ where: { groupId } })).map((row) => [row.studentId, row]));
    return {
      rules,
      ended,
      endsOn: group.endsOn.toISOString().slice(0, 10),
      rows: rows.map((row) => {
        const own = issued.get(row.id);
        return { ...row, issued: own ? { code: own.code, kind: own.kind, percent: read<Detail>(own.detail).percent, issuedAt: own.issuedAt.toISOString(), revoked: own.revokedAt ? own.revokeReason : null } : null };
      }),
    };
  }

  /** Bal bu anda jurnaldan hesablanır, brauzerdən gəlmir. */
  async issue(actor: Actor, groupId: string, studentIds: string[]) {
    const { group, rules, rows, ended } = await this.load(groupId);
    if (!rules.certificates) throw fail(409, 'CERTIFICATES_OFF', 'Bu kursda sənəd verilmir. Kursun səhifəsində aç');
    if (!ended) throw fail(409, 'COURSE_NOT_ENDED', 'Sənəd qrupun son günündən sonra verilir');
    const chosen = [...new Set(studentIds)].map((id) => rows.find((row) => row.id === id));
    if (chosen.some((row) => !row?.suggested)) throw fail(409, 'LOW_SCORE', 'Seçilənlərdən birinin balı sənəd üçün çatmır');
    const [lessons, page] = await Promise.all([
      this.prisma.lesson.findMany({ where: { groupId, cancelled: false, startsAt: { lte: new Date() } }, select: { startsAt: true, endsAt: true } }),
      this.prisma.coursePage.findUnique({ where: { courseId: group.courseId } }),
    ]);
    const hours = Math.round(lessons.reduce((sum, lesson) => sum + lesson.endsAt.getTime() - lesson.startsAt.getTime(), 0) / 3_600_000) || null;
    const title = page ? read<Localized>(page.title) : same(group.course.name);
    await this.prisma.$transaction(async (tx) => {
      for (const row of chosen) {
        const student = row!;
        const kind = student.suggested as CertificateKind;
        const detail = { from: group.startsOn.toISOString(), to: group.endsOn.toISOString(), hours, percent: student.average } satisfies Detail;
        const data = { kind, name: student.name, title, detail, locale: 'az', issuedAt: new Date(), revokedAt: null, revokeReason: '' };
        // Yenidən veriləndə nömrə qalır: kağızdakı QR yeni nəticəni göstərir.
        const { id } = await tx.certificate.upsert({ where: { groupId_studentId: { groupId, studentId: student.id } }, create: { ...data, code: certificateCode(), groupId, studentId: student.id }, update: data });
        await tx.mailJob.create({ data: { kind: 'certificate', data: { certificateId: id } } });
        const key = `certificate:${id}:${data.issuedAt.getTime()}`;
        const what = kind === 'DIPLOMA' ? 'Diplom' : 'Sertifikat';
        await notify(tx, [student.id], { kind: 'certificate', key, title: `${what} aldın`, text: `${title.az}, nəticə ${student.average} / 100`, href: '/sagird/nailiyyetler', mail: false });
        await notify(tx, await parentsOf(tx, student.id), { kind: 'certificate', key, title: `${student.name}: ${what.toLowerCase()}`, text: `${title.az}, nəticə ${student.average} / 100`, href: `/valideyn/ovlad/${student.id}` });
      }
      await this.audit.write({ action: 'certificate.issued', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: groupId }, after: chosen.map((row) => ({ name: row!.name, kind: row!.suggested, percent: row!.average })) as Prisma.InputJsonValue }, tx);
    });
  }

  async revoke(actor: Actor, code: string, reason: string) {
    const row = await this.byCode(code);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.certificate.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: reason } });
      if (!count) throw fail(409, 'CERTIFICATE_REVOKED', 'Bu sənəd ləğv olunub');
      await this.audit.write({ action: 'certificate.revoked', actorId: actor.id, ip: actor.ip, target: { type: 'certificate', id: row.id }, before: { name: `${row.name}, ${row.code}` }, after: { reason } }, tx);
    });
  }
}

/** Zala girib və ya onlayn qoşulub. */
const CAME = { cancelledAt: null, OR: [{ checkedInAt: { not: null } }, { joinedAt: { not: null } }] } satisfies Prisma.TicketWhereInput;
