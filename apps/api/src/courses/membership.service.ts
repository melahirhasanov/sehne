import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SettingsService } from '../site/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Tx = Prisma.TransactionClient;
const archived = () => fail(409, 'GROUP_ARCHIVED', 'Qrup arxivdədir, yalnız baxmaq olur');

/** "Bu müəllim bu qrupun müəllimidirmi?" Bütün kurs əməliyyatları bu yoxlamadan keçir. Üzv olmayana qrupun varlığı da deyilmir. */
@Injectable()
export class MembershipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  async teacher(actor: Actor, groupId: string, write = false, tx: Tx = this.prisma) {
    const group = actor.roles.includes('TEACHER') ? await tx.courseGroup.findFirst({ where: { id: groupId, teachers: { some: { teacherId: actor.id } } }, include: { course: true } }) : null;
    if (!group) throw notFound();
    if (write && group.archivedAt) throw archived();
    return group;
  }

  async student(actor: Actor, groupId: string, write = false, tx: Tx = this.prisma) {
    const group = actor.roles.includes('STUDENT') ? await tx.courseGroup.findFirst({ where: { id: groupId, enrollments: { some: { studentId: actor.id, leftAt: null } } }, include: { course: true } }) : null;
    if (!group) throw notFound();
    if (write && group.archivedAt) throw archived();
    await this.assertPaid(actor.id, groupId, tx);
    return group;
  }

  /** Admin ayarlarda gün yazıbsa, borcu ondan çox gecikən şagird materialı aça bilmir. Susmaya görə bağlanmır. */
  private async assertPaid(studentId: string, groupId: string, tx: Tx) {
    const { blockAfterDays } = await this.settings.get('site', tx);
    if (blockAfterDays === null) return;
    const before = new Date(Date.now() - blockAfterDays * 86_400_000);
    if (await tx.invoice.count({ where: { studentId, groupId, paidAt: null, cancelledAt: null, dueOn: { lt: before } } })) throw fail(403, 'FEE_OVERDUE', 'Kurs haqqı gecikib, ona görə qrup bağlıdır. Ödənişlər səhifəsindən ödə, dərhal açılacaq');
  }

  async member(actor: Actor, groupId: string, write = false) {
    const role = actor.roles.includes('TEACHER') && (await this.prisma.groupTeacher.count({ where: { groupId, teacherId: actor.id } })) ? ('teacher' as const) : ('student' as const);
    return { role, group: await this[role](actor, groupId, write) };
  }
}
