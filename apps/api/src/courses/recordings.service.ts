import { mkdir, open as openFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RecordingRow } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { Prisma, type Recording } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { FileStore } from '../media/file-store.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hmac, same } from '../tickets/codes.js';
import { MembershipService } from './membership.service.js';
import { RoomService } from './room.service.js';
import { indexWebm } from './webm.js';

/** Link bir dərsə baxmağa çatır. Açılanda üzvlük yenə yoxlanır: qrupdan çıxan şagirdin linki də işləmir. */
const LINK_SECONDS = 3 * 3600;
const MAX_BYTES = 8 * 1024 ** 3;
/** Müəllimin brauzeri bağlanıbsa, yazı bu müddətdən sonra özü bitir. */
const SILENT_MS = 90_000;
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

export const recordingRow = (row: Recording): RecordingRow => ({ id: row.id, startedAt: row.startedAt.toISOString(), seconds: Math.max(0, Math.round(((row.endedAt ?? row.touchedAt).getTime() - row.startedAt.getTime()) / 1000)), size: Number(row.size), ready: row.endedAt !== null });

/** Dərsin yazısı müəllimin brauzerindən hissə-hissə gəlir və yalnız qrupa açılır. */
@Injectable()
export class RecordingsService {
  private readonly log = new Logger('Recordings');
  private readonly dir: string;
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(RoomService) private readonly rooms: RoomService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FileStore) private readonly store: FileStore,
  ) {
    this.dir = store.path('recordings');
  }

  async start(actor: Actor, lessonId: string) {
    const lesson = await this.rooms.running(actor, lessonId);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.recording.create({ data: { lessonId } });
      await this.audit.write({ action: 'recording.started', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: lesson.groupId }, after: { at: lesson.startsAt.toISOString() } }, tx);
      return created;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw fail(409, 'RECORDING', 'Yazı artıq gedir');
      throw error;
    });
    this.live.lessonChanged(lessonId);
    // Razılığı olmayanlar əvvəl susdurulur, brauzer yazmağa bu cavabdan sonra başlayır.
    try {
      await this.rooms.refreshRights(lessonId);
    } catch (error) {
      await this.finish(row, new Date());
      throw error;
    }
    return { id: row.id };
  }

  /** Hissələr sıra ilə gəlir. Cavab itib təkrar göndərilən hissə ikinci dəfə yazılmır. */
  async chunk(actor: Actor, id: string, index: number, data: Buffer) {
    await this.own(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ chunks: number; size: bigint; endedAt: Date | null }[]>`SELECT "chunks", "size", "endedAt" FROM "Recording" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!row || row.endedAt) throw fail(409, 'RECORDING_ENDED', 'Bu yazı artıq bitib');
      if (index < row.chunks) return;
      if (index > row.chunks) throw fail(409, 'CHUNK_ORDER', 'Yazının əvvəlki hissəsi çatmayıb');
      if (index === 0 && !data.subarray(0, 4).equals(WEBM)) throw fail(400, 'BAD_RECORDING', 'Bu brauzerin yazısı qəbul olunmur. Chrome və ya Edge istifadə et');
      if (Number(row.size) + data.length > MAX_BYTES) throw fail(413, 'RECORDING_FULL', 'Yazı çox böyükdür');
      await mkdir(this.dir, { recursive: true });
      const file = await openFile(join(this.dir, id), index === 0 ? 'w' : 'r+');
      try {
        await file.write(data, 0, data.length, Number(row.size));
      } finally {
        await file.close();
      }
      await tx.recording.update({ where: { id }, data: { chunks: { increment: 1 }, size: { increment: data.length }, touchedAt: new Date() } });
    }, { timeout: 20_000 });
  }

  async stop(actor: Actor, id: string) {
    const row = await this.own(actor, id);
    if (!row.endedAt) await this.finish(row, new Date());
  }
  private async finish(row: Recording, endedAt: Date) {
    const { count } = await this.prisma.recording.updateMany({ where: { id: row.id, endedAt: null }, data: { endedAt } });
    if (!count) return;
    await this.prisma.recording.deleteMany({ where: { id: row.id, chunks: 0 } });
    // Alınmasa, yazı yenə açılır, sadəcə irəli çəkmək çətin olur.
    const size = await indexWebm(join(this.dir, row.id)).catch(() => null);
    if (size) await this.prisma.recording.updateMany({ where: { id: row.id }, data: { size } });
    // Cloudinary cavab verməsə belə, yazı diskdədir və bu server işlədikcə açılır.
    await this.store.push(`recordings/${row.id}`).catch((error: unknown) => this.log.error(error instanceof Error ? error.message : String(error)));
    this.live.lessonChanged(row.lessonId);
    await this.rooms.refreshRights(row.lessonId).catch(() => undefined);
  }

  async link(actor: Actor, id: string) {
    const row = await this.prisma.recording.findUnique({ where: { id }, include: { lesson: true } });
    if (!row?.endedAt) throw notFound();
    await this.members.member(actor, row.lesson.groupId);
    const expires = Math.floor(Date.now() / 1000) + LINK_SECONDS;
    return { url: `/api/v1/recordings/open/${id}.${actor.id}.${expires}.${this.sign(id, actor.id, expires).toString('base64url')}` };
  }
  /** Link yalnız onu alan adamın öz hesabında açılır: dosta göndərilən link işləmir. */
  async open(actor: Actor, token: string) {
    const [id = '', userId = '', expires = '', signature = ''] = token.split('.');
    if (userId !== actor.id || !same(this.sign(id, userId, Number(expires)), Buffer.from(signature, 'base64url'))) throw notFound();
    if (Number(expires) * 1000 < Date.now()) throw fail(410, 'LINK_EXPIRED', 'Linkin vaxtı bitib. Dərsin səhifəsinə qayıt və yazını yenidən aç');
    const row = await this.prisma.recording.findFirst({ where: { id, endedAt: { not: null }, lesson: { group: { OR: [{ teachers: { some: { teacherId: userId } } }, { enrollments: { some: { studentId: userId, leftAt: null } } }] } } } });
    if (!row) throw notFound();
    await this.store.ready(`recordings/${id}`);
    return join(this.dir, id);
  }

  async remove(actor: Actor, id: string) {
    const row = await this.own(actor, id);
    if (!row.endedAt) throw fail(409, 'RECORDING', 'Əvvəl yazını dayandır');
    await this.prisma.$transaction(async (tx) => {
      await tx.recording.delete({ where: { id } });
      await this.audit.write({ action: 'recording.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: row.lesson.groupId }, before: { at: row.lesson.startsAt.toISOString() } }, tx);
    });
    await this.store.remove(`recordings/${id}`);
  }

  async sweep() {
    for (const row of await this.prisma.recording.findMany({ where: { endedAt: null, touchedAt: { lt: new Date(Date.now() - SILENT_MS) } } })) await this.finish(row, row.touchedAt);
  }

  private async own(actor: Actor, id: string) {
    const row = await this.prisma.recording.findUnique({ where: { id }, include: { lesson: true } });
    if (!row) throw notFound();
    await this.members.teacher(actor, row.lesson.groupId, true);
    return row;
  }
  private sign(id: string, userId: string, expires: number) {
    return hmac(this.env.AUTH_SECRET, 'recording', `${id}:${userId}:${expires}`);
  }
}
