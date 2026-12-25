import { Inject, Injectable, Logger } from '@nestjs/common';
import { formatAzn, type Locale, type Localized, pick } from '@sehne/shared';
import { ENV, type Env } from '../config/env.js';
import type { MailJob } from '../generated/prisma/client.js';
import { LinkService } from '../auth/link.service.js';
import { CertificatesService } from '../certificates/certificates.service.js';
import { NoticesService } from '../notices/notices.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { orderToken } from './codes.js';
import { sitePath } from './links.js';
import { APPLICATION_MAIL, CERTIFICATE_MAIL, WISH_MAIL, DEMO_NOTE, HELLO, MAIL, REQUEST_MAIL, SIGNING_NOTE } from './mail-text.js';
import { clock, ticketsPdf, when } from './pdf.js';
import type { MailKind } from './stock.js';

const MAX_ATTEMPTS = 8;

@Injectable()
export class MailQueue {
  private readonly log = new Logger('Mail');
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
    @Inject(LinkService) private readonly links: LinkService,
    @Inject(CertificatesService) private readonly certificates: CertificatesService,
    @Inject(NoticesService) private readonly notices: NoticesService,
  ) {}

  /** Alıcı bileti gözləyir, ona görə növbəti dövrü gözləmirik. Alınmasa, dövr yenidən göndərəcək. */
  poke() {
    if (this.env.NODE_ENV !== 'test') void this.drain().catch((error: unknown) => this.log.error(error));
  }

  async drain(): Promise<void> {
    for (;;) {
      // Növbəti cəhdin vaxtı götürəndə yazılır: proses yarıda ölsə, məktub itmir, iki server eyni məktubu götürmür.
      const jobs = await this.prisma.$queryRaw<MailJob[]>`
        UPDATE "MailJob" SET "attempts" = "attempts" + 1, "nextAt" = now() + make_interval(mins => (2 ^ "attempts")::int)
        WHERE "id" IN (SELECT "id" FROM "MailJob" WHERE "sentAt" IS NULL AND "nextAt" <= now() AND "attempts" < ${MAX_ATTEMPTS} ORDER BY "nextAt" LIMIT 10 FOR UPDATE SKIP LOCKED)
        RETURNING *`;
      if (!jobs.length) return;
      // RETURNING sıranı saxlamır: "ləğv olundu" məktubu biletdən əvvəl getməsin.
      jobs.sort((a, b) => (a.id < b.id ? -1 : 1));
      for (const job of jobs) {
        try {
          await this.send(job);
          await this.prisma.mailJob.update({ where: { id: job.id }, data: { sentAt: new Date() } });
        } catch (error) {
          this.log.error(`Məktub getmədi (${job.kind}, cəhd ${job.attempts}): ${error instanceof Error ? error.message : 'naməlum xəta'}`);
        }
      }
    }
  }

  private async sendRequest(requestId: string) {
    const request = await this.prisma.eventRequest.findUnique({ where: { id: requestId } });
    if (!request) return;
    const locale = request.locale as Locale;
    const [subject, text] = REQUEST_MAIL[locale];
    await this.mail.send({ to: request.email, subject, text: `${HELLO[locale]}, ${request.name}!\n\n${text}` });
  }

  /** Sifarişə bağlı olmayan məktublar. Bu arada silinən və ya ləğv olunan şey üçün məktub getmir. */
  private readonly letters: Record<string, (data: Record<string, string>) => Promise<void>> = {
    notice: async ({ noticeId }) => {
      const row = await this.prisma.notification.findUnique({ where: { id: noticeId }, include: { user: true } });
      if (!row || row.user.blockedAt || !row.user.mailNotices) return;
      const text = [`Salam, ${row.user.name}!`, row.title, row.text, row.href && `${this.env.WEB_ORIGIN}${row.href}`, `Bildiriş məktublarını burada söndürə bilərsən: ${this.env.WEB_ORIGIN}/hesab`].filter(Boolean).join('\n\n');
      await this.mail.send({ to: row.user.email, subject: row.title, text });
    },
    invite: async ({ userId }) => {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (user && !user.passwordHash && !user.blockedAt) await this.mail.sendLink('INVITE', user, await this.links.create(user.id, 'INVITE'));
    },
    weekly: async ({ parentId, until }) => {
      const letter = await this.notices.weeklyLetter(parentId!, new Date(until!));
      if (letter) await this.mail.send({ to: letter.to, subject: 'Övladının həftəsi', text: [`Salam, ${letter.name}!`, letter.text, `Ətraflı: ${this.env.WEB_ORIGIN}/valideyn`, `Bu xülasəni burada söndürə bilərsən: ${this.env.WEB_ORIGIN}/hesab`].join('\n\n') });
    },
    certificate: async ({ certificateId }) => {
      const letter = await this.certificates.letter(certificateId!);
      if (!letter) return;
      const [subject, text] = CERTIFICATE_MAIL[letter.locale][letter.kind](letter.title);
      await this.mail.send({ to: letter.to, subject, text: [`${HELLO[letter.locale]}, ${letter.name}!`, text, letter.url].join('\n\n'), attachments: [{ filename: `${letter.code}.pdf`, content: letter.pdf }] });
    },
    application: async ({ applicationId }) => {
      const row = await this.prisma.courseApplication.findUnique({ where: { id: applicationId }, include: { course: { include: { page: true } } } });
      if (!row) return;
      const locale = row.locale as Locale;
      const [subject, text] = APPLICATION_MAIL[locale](row.course.page ? pick(row.course.page.title as Localized, locale) : row.course.name);
      await this.mail.send({ to: row.email, subject, text: [`${HELLO[locale]}, ${row.name}!`, text].join('\n\n') });
    },
    wish: async ({ wishId, visitor, eventId }) => {
      const key = { wishId_visitor: { wishId: wishId!, visitor: visitor! } };
      const vote = await this.prisma.wishVote.findUnique({ where: key, include: { wish: true } });
      const event = await this.prisma.event.findUnique({ where: { id: eventId } });
      if (!vote?.email || !event?.startsAt) return;
      const locale = vote.locale as Locale;
      const [subject, text] = WISH_MAIL[locale](vote.wish.name, pick(event.title as Localized, locale), when(event.startsAt, locale));
      await this.mail.send({ to: vote.email, subject, text: [`${HELLO[locale]}!`, text, `${this.env.WEB_ORIGIN}${sitePath(locale, `/tedbirler/${event.slug}`)}`].join('\n\n') });
      // E-poçt yalnız bu xəbər üçün verilmişdi.
      await this.prisma.wishVote.update({ where: key, data: { email: null } });
    },
  };

  private async send(job: MailJob) {
    if (job.kind === 'request') return this.sendRequest((job.data as { requestId: string }).requestId);
    if (job.kind in this.letters) return this.letters[job.kind]!(job.data as Record<string, string>);
    const kind = job.kind as MailKind;
    const data = job.data as { ticketId?: string; amount?: number; reason?: string };
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: job.orderId! },
      include: { event: { include: { venue: true, signing: true } }, tickets: { where: { cancelledAt: null }, include: { ticketType: true, slot: true }, orderBy: { id: 'asc' } } },
    });
    const locale = order.locale as Locale;
    const local = (value: unknown) => pick(value as Localized, locale);
    const { event } = order;
    // Ötürülən biletin kodu yalnız yeni sahibinə gedir.
    const tickets = kind === 'transfer' ? order.tickets.filter((item) => item.id === data.ticketId) : kind === 'tickets' ? order.tickets.filter((item) => !item.transferredAt) : [];
    // Bir biletə aid məktub onun hazırkı sahibinə gedir.
    const one = kind === 'transfer' || kind === 'near' ? order.tickets.find((item) => item.id === data.ticketId) : undefined;
    if ((kind === 'transfer' || kind === 'near') && !one) return;
    const to = one ? { name: one.holderName, email: one.holderEmail } : { name: order.buyerName, email: order.buyerEmail };
    const path = one ? `/bilet/${one.code}` : `/sifaris/${orderToken(this.env.TICKET_SECRET, order.id)}`;
    const [subject, ...lines] = MAIL[kind][locale]({
      name: to.name,
      event: local(event.title),
      when: event.startsAt ? when(event.startsAt, locale) : '',
      number: order.number,
      amount: formatAzn(data.amount ?? order.total),
      link: `${this.env.WEB_ORIGIN}${sitePath(locale, path)}`,
      until: order.expiresAt ? when(order.expiresAt, locale) : '',
      reason: kind === 'event_cancelled' ? local(event.cancelReason) : (data.reason ?? ''),
    });
    const slot = tickets[0]?.slot;
    const signing = event.signing && tickets[0] ? (slot ? SIGNING_NOTE[locale].slot(`${clock(slot.startsAt)}–${clock(slot.endsAt)}`) : SIGNING_NOTE[locale].pick) : '';
    const showDemo = order.isDemo && order.total > 0 && !one;
    const text = [`${HELLO[locale]}, ${to.name}!`, ...lines.slice(0, 1), signing, ...lines.slice(1), showDemo ? DEMO_NOTE[locale] : ''].filter(Boolean).join('\n\n');
    const pdf = tickets.length
      ? await ticketsPdf(
          tickets.map((ticket) => ({
            code: ticket.code,
            event: local(event.title),
            startsAt: event.startsAt!,
            place: event.venue ? `${local(event.venue.name)}, ${local(event.venue.address)}` : '',
            type: local(ticket.ticketType.name),
            holder: ticket.holderName,
            order: order.number,
            isDemo: order.isDemo && order.total > 0,
            slot: ticket.slot,
            locale,
          })),
        )
      : null;
    await this.mail.send({ to: to.email, subject, text, attachments: pdf ? [{ filename: `${order.number}.pdf`, content: pdf }] : [] });
  }
}
