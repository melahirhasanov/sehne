import { randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type FeedPost, type GradePolicy, type GroupHome, type GroupStudent, JOIN_ALPHABET, JOIN_LENGTH, type Paged, type signUpSchema } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { LinkService } from '../auth/link.service.js';
import { fail, forbidden, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { read } from '../events/json.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { enroll, isoDay, policyText, ruleOf, RULES } from './courses-admin.service.js';
import { byName, PERSON } from './gradebook.service.js';
import { MembershipService } from './membership.service.js';

const PAGE_SIZE = 15;
const badCode = () => fail(404, 'BAD_CODE', 'Bu kodla qrup tapılmadı. Kodu müəllimdən dəqiqləşdir', { code: 'Bu kodla qrup tapılmadı' });

@Injectable()
export class GroupsService {
  private readonly log = new Logger('Groups');
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(LinkService) private readonly links: LinkService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(MembershipService) private readonly members: MembershipService,
  ) {}

  async home(actor: Actor, id: string): Promise<GroupHome> {
    const { role } = await this.members.member(actor, id);
    const row = await this.prisma.courseGroup.findUniqueOrThrow({ where: { id }, include: { course: true, rules: RULES, teachers: { include: { teacher: PERSON } }, _count: { select: { enrollments: { where: { leftAt: null } } } } } });
    return {
      id,
      name: row.name,
      course: row.course.name,
      role,
      archived: row.archivedAt !== null,
      teachers: row.teachers.map((item) => item.teacher).sort(byName).map((item) => item.name),
      scale: read<GradePolicy>(row.policy).scale,
      startsOn: isoDay(row.startsOn),
      endsOn: isoDay(row.endsOn),
      schedule: row.rules.map(ruleOf),
      students: row._count.enrollments,
      joinCode: role === 'teacher' ? row.joinCode : null,
    };
  }

  // Lent

  async feed(actor: Actor, id: string, page: number): Promise<Paged<FeedPost>> {
    const { role, group } = await this.members.member(actor, id);
    const [rows, total, teachers] = await Promise.all([
      this.prisma.announcement.findMany({ where: { groupId: id }, orderBy: { id: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { author: PERSON, comments: { orderBy: { id: 'asc' }, include: { author: PERSON } } } }),
      this.prisma.announcement.count({ where: { groupId: id } }),
      this.prisma.groupTeacher.findMany({ where: { groupId: id } }),
    ]);
    const isTeacher = (userId: string) => teachers.some((item) => item.teacherId === userId);
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      items: rows.map((post) => ({
        id: post.id,
        author: post.author.name,
        mine: post.authorId === actor.id,
        text: post.text,
        at: post.createdAt.toISOString(),
        edited: post.editedAt !== null,
        comments: post.comments.map((item) => ({ id: item.id, author: item.author.name, mine: item.authorId === actor.id, teacher: isTeacher(item.authorId), removable: !group.archivedAt && (role === 'teacher' || item.authorId === actor.id), text: item.text, at: item.createdAt.toISOString() })),
      })),
    };
  }

  async addPost(actor: Actor, id: string, text: string) {
    await this.members.teacher(actor, id, true);
    await this.prisma.announcement.create({ data: { groupId: id, authorId: actor.id, text } });
  }
  async editPost(actor: Actor, id: string, text: string) {
    const post = await this.post(id);
    await this.members.teacher(actor, post.groupId, true);
    if (post.authorId !== actor.id) throw forbidden();
    await this.prisma.announcement.update({ where: { id }, data: { text, editedAt: new Date() } });
  }
  async removePost(actor: Actor, id: string) {
    const post = await this.post(id);
    await this.members.teacher(actor, post.groupId, true);
    await this.prisma.announcement.deleteMany({ where: { id } });
  }
  private async post(id: string) {
    const post = await this.prisma.announcement.findUnique({ where: { id } });
    if (!post) throw notFound();
    return post;
  }

  async addComment(actor: Actor, postId: string, text: string) {
    const post = await this.post(postId);
    await this.members.member(actor, post.groupId, true);
    await this.limits.hit('comment', actor.id, 60, 60);
    await this.prisma.postComment.create({ data: { postId, authorId: actor.id, text } });
  }
  async removeComment(actor: Actor, id: string) {
    const comment = await this.prisma.postComment.findUnique({ where: { id }, include: { post: true } });
    if (!comment) throw notFound();
    const { role } = await this.members.member(actor, comment.post.groupId, true);
    if (role !== 'teacher' && comment.authorId !== actor.id) throw forbidden();
    await this.prisma.postComment.deleteMany({ where: { id } });
  }

  // Müəllim: şagirdlər, kod, qiymətləndirmə qaydası

  async students(actor: Actor, id: string): Promise<GroupStudent[]> {
    await this.members.teacher(actor, id);
    const rows = await this.prisma.enrollment.findMany({ where: { groupId: id, leftAt: null }, include: { student: true } });
    return rows.map(({ student, joinedAt }) => ({ id: student.id, name: student.name, email: student.email, joinedAt: joinedAt.toISOString(), invited: student.passwordHash === null })).sort(byName);
  }

  async renewCode(actor: Actor, id: string) {
    await this.members.teacher(actor, id, true);
    const joinCode = Array.from({ length: JOIN_LENGTH }, () => JOIN_ALPHABET[randomInt(JOIN_ALPHABET.length)]).join('');
    await this.setCode(actor, id, joinCode);
    return { joinCode };
  }
  async closeCode(actor: Actor, id: string) {
    await this.members.teacher(actor, id);
    await this.setCode(actor, id, null);
  }
  private async setCode(actor: Actor, id: string, joinCode: string | null) {
    await this.prisma.$transaction(async (tx) => {
      await tx.courseGroup.update({ where: { id }, data: { joinCode } });
      await this.audit.write({ action: 'group.code_changed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, after: { state: joinCode ? 'yeni kod' : 'kod bağlandı' } }, tx);
    });
  }

  async policy(actor: Actor, id: string): Promise<GradePolicy> {
    return read<GradePolicy>((await this.members.teacher(actor, id)).policy);
  }
  async setPolicy(actor: Actor, id: string, policy: GradePolicy) {
    await this.prisma.$transaction(async (tx) => {
      const group = await this.members.teacher(actor, id, true, tx);
      await tx.courseGroup.update({ where: { id }, data: { policy } });
      await this.audit.write({ action: 'group.policy_changed', actorId: actor.id, ip: actor.ip, target: { type: 'group', id }, before: policyText(read<GradePolicy>(group.policy)), after: policyText(policy) }, tx);
    });
  }

  // Kodla qoşulma

  async join(actor: Actor, code: string) {
    await this.limits.hit('join', actor.id, 20, 60);
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.courseGroup.findFirst({ where: { joinCode: code, archivedAt: null } });
      if (!group) throw badCode();
      if (await enroll(tx, group.id, actor.id)) await this.audit.write({ action: 'group.student_joined', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: group.id }, after: { name: actor.name } }, tx);
      return { id: group.id };
    });
  }

  /**
   * Hesabı olmayan şagird. E-poçtun sahibi olduğunu şifrə linki sübut edir.
   * Ekrandakı cavab hesabın olub-olmadığını demir, bunu yalnız poçtun sahibi öyrənir.
   */
  async signUp({ code, name, email }: z.output<typeof signUpSchema>, ip: string) {
    // Bütün sinif bir məktəbin internetindən qoşula bilər.
    await this.limits.hit('sign-up-ip', ip, 60, 60);
    await this.limits.hit('sign-up', email, 5, 60);
    const group = await this.prisma.courseGroup.findFirst({ where: { joinCode: code, archivedAt: null } });
    if (!group) throw badCode();
    const invite = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.user.createMany({ data: { name, email }, skipDuplicates: true });
      const user = await tx.user.findUniqueOrThrow({ where: { email }, include: { roles: true } });
      if (count) {
        await tx.userRole.create({ data: { userId: user.id, roleKey: 'STUDENT' } });
        await this.audit.write({ action: 'user.created', actorId: null, ip, target: { type: 'user', id: user.id }, after: { name, roles: ['STUDENT'] } }, tx);
      }
      const fresh = count > 0 || (!user.passwordHash && user.roles.some((role) => role.roleKey === 'STUDENT'));
      if (user.blockedAt || !fresh) return { user, token: null };
      if (await enroll(tx, group.id, user.id)) await this.audit.write({ action: 'group.student_joined', actorId: null, ip, target: { type: 'group', id: group.id }, after: { name: user.name } }, tx);
      return { user, token: await this.links.create(user.id, 'INVITE', tx) };
    });
    const { user, token } = invite;
    if (user.blockedAt) return;
    try {
      if (token) await this.mail.sendLink('INVITE', user, token);
      else await this.mail.send({ to: email, subject: 'Səhnə hesabın artıq var', text: [`Salam, ${user.name}!`, 'Kimsə bu e-poçtla sinfə qoşulmaq istədi. Sənsənsə, hesabına daxil ol və sinif kodunu kabinetində yaz:', `${this.env.WEB_ORIGIN}/daxil-ol`, 'Bu sən deyildinsə, heç nə etmə.'].join('\n\n') });
    } catch (error) {
      this.log.error(`Məktub göndərilmədi: ${error instanceof Error ? error.message : 'naməlum'}`);
      throw fail(502, 'MAIL_FAILED', 'Məktub göndərilmədi. Bir az sonra yenidən yoxla');
    }
  }
}
