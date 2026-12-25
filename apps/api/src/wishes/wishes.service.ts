import { Inject, Injectable } from '@nestjs/common';
import { type AdminWishes, fold, type Locale, type WishStatus, type WishView } from '@sehne/shared';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { visible } from '../events/catalog.service.js';
import { az, text } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { trace } from '../stage/visitor.js';

const PUBLIC = 60;
const upcoming = (): Prisma.EventWhereInput => ({ AND: [visible(), { status: 'PUBLISHED', startsAt: { gt: new Date() } }] });

/** "Kimi görmək istəyirsən?" Yeni ad moderatordan sonra görünür: təhqir və zarafat sayta çıxmasın. */
@Injectable()
export class WishesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}
  private own = (visitor: string | null) => (visitor ? trace(this.env.TICKET_SECRET, 'wish', visitor) : '');

  async list(visitor: string | null, locale: Locale): Promise<WishView[]> {
    const own = this.own(visitor);
    const rows = await this.prisma.wish.findMany({
      where: { status: 'SHOWN' },
      include: { _count: { select: { votes: true } }, votes: { where: { visitor: own } }, speaker: { include: { events: { where: { event: upcoming() }, include: { event: true } } } } },
      orderBy: [{ votes: { _count: 'desc' } }, { id: 'asc' }],
      take: PUBLIC,
    });
    return rows.map((row) => {
      const event = row.speaker?.events.map((item) => item.event).sort((a, b) => a.startsAt!.getTime() - b.startsAt!.getTime())[0];
      return { id: row.id, name: row.name, votes: row._count.votes, voted: row.votes.length > 0, event: event ? { slug: event.slug, title: text(event.title, locale), startsAt: event.startsAt!.toISOString() } : null };
    });
  }

  /** Eyni ad ikinci dəfə yazılsa, yeni sətir yox, səs olur. */
  async add(visitor: string, input: { name: string; email: string; lang: Locale }): Promise<{ status: 'WAITING' | 'SHOWN' }> {
    const key = fold(input.name).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
    if (key.length < 3) throw fail(400, 'VALIDATION_FAILED', 'Ad və soyadı yaz', { name: 'Ad və soyadı yaz' });
    const wish = await this.prisma.wish.upsert({ where: { key }, create: { key, name: input.name }, update: {} });
    await this.save(wish.id, visitor, input);
    // Gizlədilmiş ad barədə yazana ayrıca xəbər verilmir.
    return { status: wish.status === 'SHOWN' ? 'SHOWN' : 'WAITING' };
  }
  async vote(visitor: string, id: string, input: { email: string; lang: Locale }) {
    if (!(await this.prisma.wish.count({ where: { id, status: 'SHOWN' } }))) throw notFound();
    await this.save(id, visitor, input);
  }
  private async save(wishId: string, visitor: string, { email, lang }: { email: string; lang: Locale }) {
    const key = { wishId, visitor: this.own(visitor) };
    await this.prisma.wishVote.upsert({ where: { wishId_visitor: key }, create: { ...key, email: email || null, locale: lang }, update: email ? { email, locale: lang, notifiedAt: null } : {} });
  }
  async unvote(visitor: string | null, id: string) {
    if (visitor) await this.prisma.wishVote.deleteMany({ where: { wishId: id, visitor: this.own(visitor) } });
  }

  async admin(): Promise<AdminWishes> {
    const [rows, guests] = await Promise.all([
      this.prisma.wish.findMany({ include: { speaker: true, votes: { select: { email: true } } }, orderBy: [{ votes: { _count: 'desc' } }, { id: 'desc' }], take: 500 }),
      this.prisma.speaker.findMany({ select: { id: true, name: true } }),
    ]);
    return {
      items: rows.map((row) => ({ id: row.id, name: row.name, status: row.status, votes: row.votes.length, emails: row.votes.filter((vote) => vote.email).length, speaker: row.speaker && { id: row.speaker.id, name: az(row.speaker.name) }, createdAt: row.createdAt.toISOString() })),
      guests: guests.map((row) => ({ id: row.id, name: az(row.name) })).sort((a, b) => a.name.localeCompare(b.name, 'az')),
    };
  }
  async edit(id: string, input: { name: string; status: WishStatus; speakerId: string | null }) {
    if (input.speakerId && !(await this.prisma.speaker.count({ where: { id: input.speakerId } }))) throw fail(400, 'VALIDATION_FAILED', 'Qonağı siyahıdan seç', { speakerId: 'Qonağı siyahıdan seç' });
    if (!(await this.prisma.wish.updateMany({ where: { id }, data: input })).count) throw notFound();
  }

  /** İstənilən qonağın tədbiri açılanda e-poçt yazanlara bir məktub gedir. */
  async sweep() {
    const votes = await this.prisma.wishVote.findMany({
      where: { email: { not: null }, notifiedAt: null, wish: { status: 'SHOWN', speaker: { is: { visible: true, events: { some: { event: upcoming() } } } } } },
      include: { wish: { include: { speaker: { include: { events: { where: { event: upcoming() }, include: { event: true } } } } } } },
      take: 200,
    });
    for (const vote of votes) {
      const event = vote.wish.speaker!.events[0]?.event;
      if (!event) continue;
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.wishVote.updateMany({ where: { wishId: vote.wishId, visitor: vote.visitor, notifiedAt: null }, data: { notifiedAt: new Date() } });
        if (count) await tx.mailJob.create({ data: { kind: 'wish', data: { wishId: vote.wishId, visitor: vote.visitor, eventId: event.id } } });
      });
    }
  }
}
