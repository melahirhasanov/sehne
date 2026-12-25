import type { NoticeKind } from '@sehne/shared';
import type { Prisma } from '../generated/prisma/client.js';

export type Notice = { kind: NoticeKind; /** Eyni açarla ikinci xəbər yazılmır */ key: string; title: string; text: string; href: string; mail?: boolean };

/** Xəbəri yazır. İş təkrar işləsə və ya iki server eyni anda baxsa da, adam onu bir dəfə alır. Yeni yazılanların sayını qaytarır. */
export async function notify(tx: Prisma.TransactionClient, userIds: readonly string[], { mail = true, ...notice }: Notice): Promise<number> {
  const people = await tx.user.findMany({ where: { id: { in: [...new Set(userIds)] }, blockedAt: null }, select: { id: true, mailNotices: true, passwordHash: true } });
  if (!people.length) return 0;
  const rows = await tx.notification.createManyAndReturn({ data: people.map(({ id }) => ({ ...notice, userId: id })), skipDuplicates: true, select: { id: true, userId: true } });
  // Dəvəti hələ qəbul etməyənə məktub getmir: linki aça bilməz.
  const wants = new Set(people.filter((person) => person.mailNotices && person.passwordHash).map((person) => person.id));
  if (mail) await tx.mailJob.createMany({ data: rows.filter((row) => wants.has(row.userId)).map((row) => ({ kind: 'notice', data: { noticeId: row.id } })) });
  return rows.length;
}

/** Şagirdin valideynləri. */
export const parentsOf = async (tx: Prisma.TransactionClient, studentId: string) => (await tx.parentStudent.findMany({ where: { studentId }, select: { parentId: true } })).map((row) => row.parentId);
