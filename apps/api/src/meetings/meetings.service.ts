import { Inject, Injectable } from '@nestjs/common';
import { type EventRoom, type EventRoomInput, type GuestAction, type GuestMeeting, type HostMeeting, type JoinResult, type Locale, MEETING_LATE_HOURS, type MeetingGate, type MeetingInput, type MeetingMessageRow, type MeetingPhase, type MeetingRow, type PersonRef, type VideoEntry } from '@sehne/shared';
import { type Actor, actorAreas } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { byName, PERSON } from '../courses/gradebook.service.js';
import { LiveKitService, type Rights } from '../courses/livekit.service.js';
import { text } from '../events/json.js';
import type { MeetingGuest, Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { notify } from '../notices/notify.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { guestIdOf, guestToken, isTicketCode, meetingCode } from '../tickets/codes.js';
import { when } from '../tickets/pdf.js';

const HOUR = 3_600_000;
const MESSAGES = 200;
/** Bir qonaq bir yerdən: ikinci cihaz qoşulanda video server birincini çıxarır, link paylaşmaq işə yaramır. */
const GUEST_DEVICE = 'guest000';
const WITH = { event: true, hosts: { include: { user: PERSON } } } satisfies Prisma.MeetingInclude;
type Meeting = Prisma.MeetingGetPayload<{ include: typeof WITH }>;
type Tx = Prisma.TransactionClient;

const roomOf = (id: string) => `meet_${id}`;
const liveOf = (id: string) => `meet:${id}`;
/** Tədbirin vaxtı dəyişəndə onlayn zal da onunla dəyişir. */
const timesOf = (meeting: Meeting) => ({ startsAt: meeting.event?.startsAt ?? meeting.startsAt, endsAt: meeting.event?.endsAt ?? meeting.endsAt });
const titleOf = (meeting: Meeting, locale: Locale = 'az') => (meeting.event ? text(meeting.event.title, locale) : meeting.title);
const passed = (meeting: Meeting, now = Date.now()) => timesOf(meeting).endsAt.getTime() + MEETING_LATE_HOURS * HOUR < now || (meeting.event !== null && (meeting.event.status === 'CANCELLED' || meeting.event.deletedAt !== null));
const rightsOf = (meeting: { everyone: boolean }, guest: { speaker: boolean }): Rights => ({ publish: meeting.everyone || guest.speaker, share: guest.speaker });
const gateOf = (guest: MeetingGuest | null): MeetingGate => (!guest ? 'name' : guest.removedAt ? 'removed' : guest.admitted ? null : 'waiting');

/** Onlayn seminar və başqa görüşlər. Qonaq linklə və ya biletlə girir, hesab lazım deyil. */
@Injectable()
export class MeetingsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(LiveKitService) private readonly video: LiveKitService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  private phase(meeting: Meeting): MeetingPhase {
    if (passed(meeting)) return 'over';
    if (!this.video.enabled) return 'off';
    if (meeting.closedAt) return 'over';
    return meeting.openedAt ? 'open' : 'wait';
  }
  private link = (meeting: Meeting) => (meeting.eventId ? '' : `${this.env.WEB_ORIGIN}/gorus/${meeting.code}`);
  private stage = (meeting: Meeting) => (meeting.event?.status === 'PUBLISHED' && meeting.event.publishAt ? `/tedbirler/${meeting.event.slug}/canli` : null);

  private async messages(id: string, authorId: string | null): Promise<MeetingMessageRow[]> {
    const rows = await this.prisma.meetingMessage.findMany({ where: { meetingId: id }, orderBy: { id: 'desc' }, take: MESSAGES });
    return rows.reverse().map((row) => ({ id: row.id, name: row.name, host: row.host, mine: row.authorId === authorId, text: row.text, at: row.at.toISOString() }));
  }
  private async base(meeting: Meeting, authorId: string | null, locale: Locale) {
    const { startsAt, endsAt } = timesOf(meeting);
    return { title: titleOf(meeting, locale), startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), phase: this.phase(meeting), everyone: meeting.everyone, stage: this.stage(meeting), live: liveOf(meeting.id), messages: authorId ? await this.messages(meeting.id, authorId) : [] };
  }

  // Qonaq

  /** Linkdəki kod ya görüşün, ya da biletin kodudur. */
  private async seat(code: string, guest: string) {
    if (isTicketCode(this.env.TICKET_SECRET, code)) {
      const ticket = await this.prisma.ticket.findUnique({ where: { code }, include: { guest: true, event: { include: { meeting: { include: WITH } } } } });
      if (!ticket || ticket.cancelledAt || !ticket.event.meeting) throw notFound();
      return { meeting: ticket.event.meeting, ticket, person: ticket.guest };
    }
    const meeting = await this.prisma.meeting.findFirst({ where: { code, eventId: null }, include: WITH });
    if (!meeting) throw notFound();
    const id = guest && guestIdOf(this.env.TICKET_SECRET, guest);
    return { meeting, ticket: null, person: id ? await this.prisma.meetingGuest.findFirst({ where: { id, meetingId: meeting.id } }) : null };
  }

  async guestView(code: string, guest: string, locale: Locale): Promise<GuestMeeting> {
    const { meeting, ticket, person } = await this.seat(code, guest);
    const gate = gateOf(person);
    const rights = rightsOf(meeting, person ?? { speaker: false });
    return { ...(await this.base(meeting, gate === null ? person!.id : null, locale)), gate, name: person?.name ?? ticket?.holderName ?? '', canSpeak: rights.publish, canShare: rights.share, hand: Boolean(person?.handAt), ticket: ticket !== null };
  }

  async join(code: string, guest: string, name: string): Promise<JoinResult> {
    const { meeting, ticket, person } = await this.seat(code, guest);
    const shown = name || ticket?.holderName || '';
    if (shown.length < 2) throw fail(400, 'VALIDATION_FAILED', 'Adını yaz', { name: 'Adını yaz' });
    if (this.phase(meeting) === 'over') throw fail(409, 'MEETING_OVER', 'Görüş bitib');
    if (person?.removedAt && ticket) throw fail(403, 'REMOVED', 'Aparıcı səni görüşdən çıxarıb');
    if (person && !person.removedAt) {
      await this.prisma.meetingGuest.update({ where: { id: person.id }, data: { name: shown } });
      return { guest: guestToken(this.env.TICKET_SECRET, person.id) };
    }
    await this.limits.hit('meeting-join', meeting.id, 1000, 60);
    const data = { meetingId: meeting.id, name: shown, admitted: !meeting.waiting };
    // Bilet sahibi iki tabdan eyni anda girsə, yer bir dənədir.
    if (ticket) await this.prisma.meetingGuest.createMany({ data: { ...data, ticketId: ticket.id }, skipDuplicates: true });
    const row = ticket ? await this.prisma.meetingGuest.findUniqueOrThrow({ where: { ticketId: ticket.id } }) : await this.prisma.meetingGuest.create({ data });
    this.live.soon(liveOf(meeting.id));
    return { guest: guestToken(this.env.TICKET_SECRET, row.id) };
  }

  /** İçəridə olan qonaq. */
  private async inside(code: string, guest: string) {
    const seat = await this.seat(code, guest);
    const gate = gateOf(seat.person);
    if (gate === 'removed') throw fail(403, 'REMOVED', 'Aparıcı səni görüşdən çıxarıb');
    if (gate !== null) throw fail(403, 'NOT_ADMITTED', 'Aparıcının icazəsini gözlə');
    if (this.phase(seat.meeting) !== 'open') throw fail(409, 'ROOM_NOT_OPEN', 'Görüş hazırda açıq deyil');
    return { ...seat, person: seat.person! };
  }
  async enter(code: string, guest: string): Promise<VideoEntry> {
    const { meeting, ticket, person } = await this.inside(code, guest);
    const entry = await this.video.tokenFor({ id: person.id, name: person.name, teacher: false }, GUEST_DEVICE, roomOf(meeting.id), rightsOf(meeting, person));
    // Onlayn iştirak da sertifikat üçün sayılır. Qapıdakı yoxlanışa toxunmur.
    if (ticket && !ticket.joinedAt) await this.prisma.ticket.update({ where: { id: ticket.id }, data: { joinedAt: new Date() } });
    return entry;
  }
  async hand(code: string, guest: string, up: boolean) {
    const { meeting, person } = await this.inside(code, guest);
    await this.prisma.meetingGuest.update({ where: { id: person.id }, data: { handAt: up ? (person.handAt ?? new Date()) : null } });
    this.live.soon(liveOf(meeting.id));
  }
  async say(code: string, guest: string, message: string) {
    const { meeting, person } = await this.inside(code, guest);
    await this.limits.hit('meeting-chat', person.id, 20, 1);
    await this.write(meeting.id, { authorId: person.id, name: person.name, host: false, text: message });
  }
  private async write(meetingId: string, data: { authorId: string; name: string; host: boolean; text: string }) {
    await this.prisma.meetingMessage.create({ data: { ...data, meetingId } });
    this.live.soon(liveOf(meetingId));
  }

  // Aparıcı

  /** Aparıcı siyahıdakı adam və ya görüşləri idarə edən işçidir. */
  private async host(actor: Actor, id: string) {
    const meeting = await this.prisma.meeting.findUnique({ where: { id }, include: WITH });
    const allowed = meeting && (meeting.hosts.some((item) => item.userId === actor.id) || (actorAreas(actor).includes('admin') && actor.permissions.has('meeting.run')));
    if (!allowed) throw notFound();
    return meeting;
  }
  async hostView(actor: Actor, id: string): Promise<HostMeeting> {
    const meeting = await this.host(actor, id);
    const people = await this.prisma.meetingGuest.findMany({ where: { meetingId: id, removedAt: null }, orderBy: [{ handAt: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }], take: 1000 });
    return { ...(await this.base(meeting, actor.id, 'az')), id, waiting: meeting.waiting, link: this.link(meeting), canOpen: this.video.enabled && !passed(meeting), people: people.map((row) => ({ id: row.id, name: row.name, admitted: row.admitted, speaker: row.speaker, hand: row.handAt?.toISOString() ?? null })) };
  }
  async open(actor: Actor, id: string) {
    const meeting = await this.host(actor, id);
    if (!this.video.enabled) throw fail(503, 'VIDEO_OFF', 'Video server qoşulmayıb');
    if (passed(meeting)) throw fail(409, 'MEETING_OVER', 'Görüşün vaxtı keçib. Yeni görüş yarat');
    await this.video.ping();
    await this.prisma.meeting.update({ where: { id }, data: { openedAt: meeting.openedAt ?? new Date(), closedAt: null } });
    this.live.soon(liveOf(id));
  }
  async close(actor: Actor, id: string) {
    await this.host(actor, id);
    await this.shut(id);
  }
  private async shut(id: string) {
    await this.prisma.meeting.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } });
    await this.prisma.meetingGuest.updateMany({ where: { meetingId: id }, data: { handAt: null } });
    if (this.video.enabled) await this.video.closeNamed(roomOf(id));
    this.live.soon(liveOf(id));
  }
  async hostEnter(actor: Actor, id: string, device: string): Promise<VideoEntry> {
    const meeting = await this.host(actor, id);
    if (this.phase(meeting) !== 'open') throw fail(409, 'ROOM_NOT_OPEN', 'Görüş hazırda açıq deyil');
    return this.video.tokenFor({ id: actor.id, name: actor.name, teacher: true }, device, roomOf(id), { publish: true, share: true });
  }
  async hostSay(actor: Actor, id: string, message: string) {
    const meeting = await this.host(actor, id);
    if (this.phase(meeting) !== 'open') throw fail(409, 'ROOM_NOT_OPEN', 'Görüş hazırda açıq deyil');
    await this.write(id, { authorId: actor.id, name: actor.name, host: true, text: message });
  }
  async mode(actor: Actor, id: string, input: { everyone: boolean; waiting: boolean }) {
    const meeting = await this.host(actor, id);
    await this.prisma.meeting.update({ where: { id }, data: input });
    if (!input.waiting) await this.prisma.meetingGuest.updateMany({ where: { meetingId: id, admitted: false, removedAt: null }, data: { admitted: true } });
    if (meeting.everyone !== input.everyone && this.phase(meeting) === 'open') {
      const guests = await this.prisma.meetingGuest.findMany({ where: { meetingId: id } });
      await this.video.allowIn(roomOf(id), new Map(guests.map((guest) => [guest.id, rightsOf(input, guest)])));
    }
    this.live.soon(liveOf(id));
  }
  async act(actor: Actor, id: string, guestId: string, action: GuestAction) {
    const meeting = await this.host(actor, id);
    const guest = await this.prisma.meetingGuest.findFirst({ where: { id: guestId, meetingId: id, removedAt: null } });
    if (!guest) throw notFound();
    const room = roomOf(id);
    if (action === 'mute') return this.video.muteIn(room, guestId);
    const data = { admit: { admitted: true }, remove: { removedAt: new Date(), handAt: null, speaker: false }, speak: { speaker: true, admitted: true, handAt: null }, listen: { speaker: false }, lower: { handAt: null } }[action];
    await this.prisma.$transaction(async (tx) => {
      await tx.meetingGuest.update({ where: { id: guestId }, data });
      if (action === 'remove') await this.audit.write({ action: 'meeting.guest_removed', actorId: actor.id, ip: actor.ip, target: { type: 'meeting', id }, before: { name: titleOf(meeting) }, after: { guest: guest.name } }, tx);
    });
    if (action === 'remove') await this.video.removeFrom(room, guestId);
    if (action === 'speak' || action === 'listen') await this.video.allowIn(room, new Map([[guestId, rightsOf(meeting, { speaker: action === 'speak' })]]));
    this.live.soon(liveOf(id));
  }

  // Admin

  private row(meeting: Meeting, guests: number): MeetingRow {
    const { startsAt, endsAt } = timesOf(meeting);
    return { id: meeting.id, title: titleOf(meeting), startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), phase: this.phase(meeting), hosts: meeting.hosts.map((item) => item.user).sort(byName), event: meeting.event && { id: meeting.event.id, name: titleOf(meeting) }, link: this.link(meeting), everyone: meeting.everyone, waiting: meeting.waiting, guests };
  }
  async list(period: 'upcoming' | 'past'): Promise<MeetingRow[]> {
    const ends = period === 'past' ? { lt: new Date() } : { gte: new Date() };
    const rows = await this.prisma.meeting.findMany({ where: { OR: [{ eventId: null, endsAt: ends }, { event: { deletedAt: null, endsAt: ends } }] }, include: { ...WITH, _count: { select: { guests: true } } }, take: 200 });
    return rows.map((row) => this.row(row, row._count.guests)).sort((a, b) => (period === 'past' ? -1 : 1) * a.startsAt.localeCompare(b.startsAt));
  }
  /** Aparıcı işçi və ya müəllim ola bilər. Hesabı olmayan natiqə link verilir, aparıcı onu danışmağa çağırır. */
  async staff(): Promise<PersonRef[]> {
    const rows = await this.prisma.user.findMany({ where: { blockedAt: null, roles: { some: { roleKey: { notIn: ['STUDENT', 'PARENT'] } } } }, ...PERSON });
    return rows.sort(byName);
  }
  private async setHosts(tx: Tx, meetingId: string, hostIds: string[], title: string, startsAt: Date) {
    const ids = [...new Set(hostIds)];
    if ((await tx.user.count({ where: { id: { in: ids }, blockedAt: null, roles: { some: { roleKey: { notIn: ['STUDENT', 'PARENT'] } } } } })) !== ids.length) throw fail(400, 'NOT_STAFF', 'Aparıcı işçi və ya müəllim olmalıdır', { hostIds: 'Aparıcını siyahıdan seç' });
    await tx.meetingHost.deleteMany({ where: { meetingId, userId: { notIn: ids } } });
    await tx.meetingHost.createMany({ data: ids.map((userId) => ({ meetingId, userId })), skipDuplicates: true });
    await notify(tx, ids, { kind: 'meeting', key: `meeting:${meetingId}:${startsAt.getTime()}`, title: `Aparıcısan: ${title}`, text: `Onlayn görüş ${when(startsAt, 'az')} başlayır.`, href: `/otaq/gorus/${meetingId}` });
  }

  async save(actor: Actor, id: string | null, { hostIds, ...input }: MeetingInput) {
    return this.prisma.$transaction(async (tx) => {
      const old = id ? await tx.meeting.findFirst({ where: { id, eventId: null } }) : null;
      if (id && !old) throw notFound();
      const row = old ? await tx.meeting.update({ where: { id: old.id }, data: input }) : await tx.meeting.create({ data: { ...input, code: meetingCode() } });
      await this.setHosts(tx, row.id, hostIds, input.title, row.startsAt);
      await this.audit.write({ action: old ? 'meeting.updated' : 'meeting.created', actorId: actor.id, ip: actor.ip, target: { type: 'meeting', id: row.id }, ...(old && { before: { name: old.title, startsAt: old.startsAt.toISOString() } }), after: { name: input.title, startsAt: input.startsAt } }, tx);
      return { id: row.id };
    });
  }
  async remove(actor: Actor, id: string) {
    const meeting = await this.prisma.meeting.findFirst({ where: { id, eventId: null }, include: WITH });
    if (!meeting) throw notFound();
    if (this.phase(meeting) === 'open') throw fail(409, 'MEETING_OPEN', 'Görüş gedir. Əvvəl otağı bağla');
    await this.prisma.$transaction(async (tx) => {
      await tx.meeting.delete({ where: { id } });
      await this.audit.write({ action: 'meeting.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'meeting', id }, before: { name: meeting.title } }, tx);
    });
  }

  async eventRoom(eventId: string): Promise<EventRoom> {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { meeting: { include: { ...WITH, _count: { select: { guests: true } } } } } });
    if (!event) throw notFound();
    return { video: this.video.enabled, online: event.format !== 'LIVE', room: event.meeting && this.row(event.meeting, event.meeting._count.guests), staff: await this.staff() };
  }
  async setEventRoom(actor: Actor, eventId: string, { on, hostIds, ...input }: EventRoomInput) {
    await this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { meeting: { include: { _count: { select: { guests: true } } } } } });
      if (!event) throw notFound();
      const title = text(event.title, 'az');
      if (!on) {
        if (!event.meeting) return;
        if (event.meeting._count.guests) throw fail(409, 'MEETING_USED', 'Onlayn zala artıq giriblər, silinmir');
        await tx.meeting.delete({ where: { id: event.meeting.id } });
        return this.audit.write({ action: 'meeting.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: eventId }, before: { name: title } }, tx);
      }
      if (!event.startsAt || !event.endsAt) throw fail(409, 'EVENT_NO_TIME', 'Əvvəl tədbirin vaxtını yaz');
      const row = await tx.meeting.upsert({ where: { eventId }, create: { ...input, eventId, title, startsAt: event.startsAt, endsAt: event.endsAt, code: meetingCode() }, update: input });
      await this.setHosts(tx, row.id, hostIds, title, event.startsAt);
      await this.audit.write({ action: event.meeting ? 'meeting.updated' : 'meeting.created', actorId: actor.id, ip: actor.ip, target: { type: 'event', id: eventId }, after: input }, tx);
    });
  }

  /** Aparıcı bağlamağı unudubsa. */
  async sweep() {
    const open = await this.prisma.meeting.findMany({ where: { openedAt: { not: null }, closedAt: null }, include: WITH });
    for (const meeting of open) if (passed(meeting)) await this.shut(meeting.id);
  }
}
