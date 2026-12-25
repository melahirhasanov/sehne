import { Inject, Injectable } from '@nestjs/common';
import { type AdminRequest, eventRequestSchema, fold, REQUEST_STATUSES, type RequestBoard, type RequestBudget, type RequestCard, type RequestService as Service, type RequestStatus } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { az, words } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailQueue } from '../tickets/mail-queue.service.js';

const COLUMN = 50;
const WITH = { type: true } satisfies Prisma.EventRequestInclude;
type Row = Prisma.EventRequestGetPayload<{ include: typeof WITH }>;
const card = (row: Row): RequestCard => ({ id: row.id, status: row.status, name: row.name, type: row.type && az(row.type.name), day: row.day?.toISOString().slice(0, 10) ?? null, guests: row.guests, budget: row.budget as RequestBudget, wantedGuest: row.wantedGuest, createdAt: row.createdAt.toISOString() });

/** "Tədbir təşkil et" müraciətləri. */
@Injectable()
export class RequestsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MailQueue) private readonly mails: MailQueue,
  ) {}

  async types() {
    return this.prisma.eventType.findMany({ orderBy: [{ position: 'asc' }, { slug: 'asc' }] });
  }

  async create({ day, lang, ...input }: z.output<typeof eventRequestSchema>) {
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.eventType.count({ where: { id: input.typeId } }))) throw fail(400, 'VALIDATION_FAILED', 'Tədbir tipini seç', { typeId: 'Tədbir tipini seç' });
      const { id } = await tx.eventRequest.create({ data: { ...input, day: day ? new Date(day) : null, locale: lang, searchText: fold(`${input.name} ${input.email} ${input.phone} ${input.wantedGuest}`) } });
      await tx.mailJob.create({ data: { kind: 'request', data: { requestId: id } } });
    });
    this.mails.poke();
  }

  async board(q: string): Promise<RequestBoard> {
    const match: Prisma.EventRequestWhereInput = { AND: words(q).map((word) => ({ OR: [{ searchText: { contains: word } }, { type: { searchText: { contains: word } } }] })) };
    const columns = await Promise.all(
      REQUEST_STATUSES.map(async (status) => {
        const where = { AND: [match, { status }] };
        const [items, total] = await Promise.all([this.prisma.eventRequest.findMany({ where, include: WITH, orderBy: [{ createdAt: status === 'NEW' ? 'asc' : 'desc' }, { id: 'asc' }], take: COLUMN }), this.prisma.eventRequest.count({ where })]);
        return [status, { total, items: items.map(card) }] as const;
      }),
    );
    return Object.fromEntries(columns) as RequestBoard;
  }

  async detail(id: string): Promise<AdminRequest> {
    const row = await this.prisma.eventRequest.findUnique({ where: { id }, include: { ...WITH, notes: { orderBy: { id: 'desc' }, include: { author: true } } } });
    if (!row) throw notFound();
    return { ...card(row), email: row.email, phone: row.phone, services: row.services as Service[], message: row.message, locale: row.locale, notes: row.notes.map((note) => ({ id: note.id, author: note.author?.name ?? null, text: note.text, at: note.createdAt.toISOString() })) };
  }

  async setStatus(actor: Actor, id: string, status: RequestStatus) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "EventRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const old = await tx.eventRequest.findUnique({ where: { id } });
      if (!old) throw notFound();
      if (old.status === status) return;
      await tx.eventRequest.update({ where: { id }, data: { status } });
      await this.audit.write({ action: 'request.status_changed', actorId: actor.id, ip: actor.ip, target: { type: 'request', id }, before: { status: old.status }, after: { status } }, tx);
    });
  }

  async addNote(actor: Actor, id: string, text: string) {
    if (!(await this.prisma.eventRequest.count({ where: { id } }))) throw notFound();
    await this.prisma.eventRequestNote.create({ data: { requestId: id, authorId: actor.id, text } });
  }

  /** Spam və ya insanın öz istəyi: şəxsi məlumat tam silinir, jurnalda yalnız fakt qalır. */
  async remove(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.eventRequest.deleteMany({ where: { id } });
      if (!count) throw notFound();
      await this.audit.write({ action: 'request.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'request', id } }, tx);
    });
  }
}
