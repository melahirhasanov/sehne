import { Inject, Injectable } from '@nestjs/common';
import type { CheckinEvent, CheckinTicket, Scan, ScanResult } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { az, words } from '../events/json.js';
import { Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isTicketCode } from './codes.js';

const HOUR = 3_600_000;
const TICKET = { ticketType: true, event: true } satisfies Prisma.TicketInclude;
type Row = Prisma.TicketGetPayload<{ include: typeof TICKET }>;

@Injectable()
export class CheckinService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    @Inject(LiveService) private readonly live: LiveService,
  ) {}

  /** Bu gün və gələcək tədbirlər. Bitəndən 12 saat sonra siyahıdan çıxır. */
  async events(): Promise<CheckinEvent[]> {
    return this.summary({ endsAt: { gte: new Date(Date.now() - 12 * HOUR) } });
  }

  async event(id: string): Promise<CheckinEvent> {
    const [event] = await this.summary({ id });
    if (!event) throw notFound();
    return event;
  }

  private async summary(where: Prisma.EventWhereInput): Promise<CheckinEvent[]> {
    const events = await this.prisma.event.findMany({ where: { AND: [where, { deletedAt: null, status: 'PUBLISHED', startsAt: { not: null }, sales: { isNot: null } }] }, include: { venue: true, ticketTypes: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 50 });
    const live = { eventId: { in: events.map((row) => row.id) }, cancelledAt: null };
    const [all, arrived] = await Promise.all([this.prisma.ticket.groupBy({ by: ['ticketTypeId'], where: live, _count: true }), this.prisma.ticket.groupBy({ by: ['ticketTypeId'], where: { ...live, checkedInAt: { not: null } }, _count: true })]);
    const count = (rows: { ticketTypeId: string; _count: number }[], id: string) => rows.find((row) => row.ticketTypeId === id)?._count ?? 0;
    return events.map((event) => {
      const types = event.ticketTypes.map((type) => ({ name: az(type.name), arrived: count(arrived, type.id), total: count(all, type.id) })).filter((type) => type.total > 0);
      const sum = (key: 'arrived' | 'total') => types.reduce((value, type) => value + type[key], 0);
      return { id: event.id, title: az(event.title), startsAt: event.startsAt!.toISOString(), endsAt: event.endsAt!.toISOString(), venue: event.venue && az(event.venue.name), arrived: sum('arrived'), total: sum('total'), types };
    });
  }

  /** Oflayn oxunan kod sonradan göndərilir: girişin vaxtı oxunduğu andır, amma gələcək və ya çox köhnə vaxt qəbul olunmur. */
  async scan(actor: Actor, eventId: string, input: { code: string; clientId: string; scannedAt: string | null }): Promise<Scan> {
    const ticket = isTicketCode(this.env.TICKET_SECRET, input.code) ? await this.prisma.ticket.findUnique({ where: { code: input.code }, include: TICKET }) : null;
    const now = Date.now();
    const scanned = input.scannedAt ? new Date(input.scannedAt).getTime() : now;
    return this.admit(actor, eventId, ticket, input.clientId, new Date(scanned <= now && scanned > now - 24 * HOUR ? scanned : now));
  }

  async manual(actor: Actor, eventId: string, ticketId: string, clientId: string): Promise<Scan> {
    const ticket = await this.prisma.ticket.findFirst({ where: { id: ticketId, eventId }, include: TICKET });
    if (!ticket) throw notFound();
    return this.admit(actor, eventId, ticket, clientId, new Date());
  }

  private async admit(actor: Actor, eventId: string, ticket: Row | null, clientId: string, at: Date): Promise<Scan> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null, status: 'PUBLISHED' } });
    if (!event) throw fail(409, 'EVENT_CLOSED', 'Bu tədbir ləğv olunub və ya saytda deyil');
    const repeat = async () => {
      const old = await this.prisma.checkIn.findUnique({ where: { clientId }, include: { ticket: { include: TICKET } } });
      if (old && (old.actorId !== actor.id || old.eventId !== eventId)) throw fail(409, 'CLIENT_ID_USED', 'Bu oxutma artıq qeydə alınıb');
      return old && view(old.result as ScanResult, old.ticket, old.at);
    };
    const known = await repeat();
    if (known) return known;
    try {
      const scan = await this.prisma.$transaction(async (tx) => {
        let result: ScanResult = 'invalid';
        let time: Date | null = null;
        if (ticket) {
          if (ticket.eventId !== eventId) result = 'wrong_event';
          else {
            // Şərt və yazı bir əmrdədir: eyni bileti iki telefon eyni anda oxusa, yalnız biri yaşıl olur.
            const { count } = await tx.ticket.updateMany({ where: { id: ticket.id, code: ticket.code, checkedInAt: null, cancelledAt: null }, data: { checkedInAt: at } });
            const fresh = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
            result = count ? 'ok' : fresh.cancelledAt ? 'cancelled' : fresh.code !== ticket.code ? 'invalid' : 'used';
            time = fresh.checkedInAt;
          }
        }
        await tx.checkIn.create({ data: { clientId, eventId, ticketId: ticket?.id ?? null, actorId: actor.id, result, at: time } });
        return view(result, ticket, time);
      });
      // Girişdən keçən imza növbəsinə düşür.
      if (scan.result === 'ok') this.live.signingChanged(event.slug);
      return scan;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return (await repeat())!;
      throw error;
    }
  }

  async search(eventId: string, q: string): Promise<CheckinTicket[]> {
    const rows = await this.prisma.ticket.findMany({ where: { eventId, cancelledAt: null, AND: words(q).map((word) => ({ searchText: { contains: word } })) }, include: { ticketType: true, order: true }, orderBy: [{ holderName: 'asc' }, { id: 'asc' }], take: 30 });
    return rows.map((row) => ({ id: row.id, holder: row.holderName, type: az(row.ticketType.name), order: row.order.number, checkedInAt: row.checkedInAt?.toISOString() ?? null }));
  }

  /** Səhv oxudulan bilet. Jurnalda qalır. */
  async undo(actor: Actor, eventId: string, ticketId: string) {
    const slug = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.ticket.updateMany({ where: { id: ticketId, eventId, checkedInAt: { not: null } }, data: { checkedInAt: null } });
      if (!count) throw notFound();
      const ticket = await tx.ticket.findUniqueOrThrow({ where: { id: ticketId }, include: { event: true } });
      await this.audit.write({ action: 'ticket.checkin_undone', actorId: actor.id, ip: actor.ip, target: { type: 'order', id: ticket.orderId }, after: { holder: ticket.holderName } }, tx);
      return ticket.event.slug;
    });
    this.live.signingChanged(slug);
  }
}

const view = (result: ScanResult, ticket: Row | null, at: Date | null): Scan => ({
  result,
  holder: ticket?.holderName ?? null,
  type: ticket && az(ticket.ticketType.name),
  at: at?.toISOString() ?? null,
  event: result === 'wrong_event' && ticket ? az(ticket.event.title) : null,
});
