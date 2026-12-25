import { Inject, Injectable } from '@nestjs/common';
import type { Role } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, forbidden, notFound } from '../common/fail.js';
import { CourseFilesService } from '../courses/course-files.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const BY = { studentId: true } as const;

/** Şəxsi məlumatın surəti və silinməsi. */
@Injectable()
export class PersonalDataService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CourseFilesService) private readonly files: CourseFilesService,
  ) {}

  /** Öz məlumatı. Valideyn uşağının məlumatını da alır. */
  async own(actor: Actor) {
    // Admin "onun kimi" baxanda məlumatı jurnala düşmədən endirə bilməsin.
    if (actor.viewer) throw forbidden();
    const children = await this.prisma.parentStudent.findMany({ where: { parentId: actor.id }, select: BY });
    return { hazırlanıb: new Date().toISOString(), hesab: await this.read(actor.id), uşaqlar: await Promise.all(children.map(({ studentId }) => this.read(studentId))) };
  }

  async ofUser(actor: Actor, id: string) {
    const data = await this.read(id);
    await this.audit.write({ action: 'user.data_exported', actorId: actor.id, ip: actor.ip, target: { type: 'user', id } });
    return { hazırlanıb: new Date().toISOString(), hesab: data };
  }

  /** Şifrə, giriş açarı, müəllimin hələ açmadığı bal və başqa adamların adı bura düşmür. */
  private async read(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true, name: true, email: true, createdAt: true, lastLoginAt: true, mailNotices: true, mailWeekly: true,
        roles: { select: { roleKey: true } },
        sessions: { where: { revokedAt: null }, select: { ip: true, userAgent: true, lastSeenAt: true } },
        enrollments: { select: { joinedAt: true, leftAt: true, group: { select: { name: true, course: { select: { name: true } } } } } },
        attendance: { select: { status: true, lesson: { select: { startsAt: true } } } },
        lessonGuests: { where: { reason: { not: null } }, select: { reason: true, reasonAt: true, lesson: { select: { startsAt: true } } } },
        submissions: { select: { text: true, url: true, submittedAt: true, returnedAt: true, percent: true, feedback: true, gradedAt: true, assignment: { select: { title: true, quiz: { select: { id: true } } } } } },
        attempts: { select: { number: true, startedAt: true, submittedAt: true, quiz: { select: { assignment: { select: { title: true } } } }, answers: { select: { value: true } } } },
        courseFiles: { select: { name: true, size: true, createdAt: true } },
        comments: { select: { text: true, createdAt: true } },
        messages: { select: { text: true, at: true } },
        practice: { select: { topic: true, share: true, at: true } },
        consent: { select: { allowed: true, at: true } },
        certificates: { select: { code: true, kind: true, issuedAt: true, revokedAt: true } },
        invoices: { select: { number: true, period: true, amount: true, dueOn: true, paidAt: true, cancelledAt: true } },
        notifications: { select: { title: true, text: true, createdAt: true } },
      },
    });
    if (!user) throw notFound();
    // Quizin balı nəticə açılandan sonra kabinetdə görünür, burada qaydanı təkrarlamırıq.
    return { ...user, submissions: user.submissions.map(({ assignment, percent, feedback, ...row }) => ({ ...row, title: assignment.title, ...(assignment.quiz || !row.gradedAt ? {} : { percent, feedback }) })) };
  }

  /**
   * Geri qayıtmır. Şagirdin işləri, faylları, davamiyyəti, yazışması və sənədləri silinir.
   * Hesablar və jurnal adsız qalır: mühasibat və təhlükəsizlik üçün lazımdır. Müəllimin dərs materialı qrupundur, qalır.
   */
  async erase(actor: Actor, id: string, email: string) {
    if (id === actor.id) throw fail(409, 'OWN_ACCOUNT', 'Öz hesabını silə bilməzsən');
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, include: { roles: true } });
      if (!user) throw notFound();
      const roles = user.roles.map((row) => row.roleKey as Role);
      if (roles.includes('SUPER_ADMIN')) throw fail(409, 'SUPER_ADMIN', 'Əvvəlcə bu hesabın super admin rolunu al');
      if (user.email !== email) throw fail(400, 'WRONG_EMAIL', 'E-poçt uyğun gəlmir', { email: 'Hesabın e-poçtunu olduğu kimi yaz' });
      const mine = { studentId: id };
      const own = { userId: id };
      const by = { authorId: id };
      const files = roles.includes('TEACHER') ? [] : await tx.courseFile.findMany({ where: { ownerId: id }, select: { id: true } });
      await tx.courseFile.deleteMany({ where: { id: { in: files.map((file) => file.id) } } });
      await tx.certificate.deleteMany({ where: mine });
      await tx.attempt.deleteMany({ where: mine });
      await tx.submission.deleteMany({ where: mine });
      await tx.quizStudent.deleteMany({ where: mine });
      await tx.attendanceChange.deleteMany({ where: mine });
      await tx.attendance.deleteMany({ where: mine });
      await tx.enrollment.deleteMany({ where: mine });
      await tx.lessonGuest.deleteMany({ where: mine });
      await tx.practiceAnswer.deleteMany({ where: mine });
      await tx.recordingConsent.deleteMany({ where: mine });
      await tx.recordingConsent.updateMany({ where: { parentId: id }, data: { parentId: null } });
      await tx.lessonPresence.deleteMany({ where: own });
      await tx.lessonVote.deleteMany({ where: own });
      await tx.meetingHost.deleteMany({ where: own });
      await tx.notification.deleteMany({ where: own });
      await tx.postComment.deleteMany({ where: by });
      await tx.lessonMessage.deleteMany({ where: by });
      await tx.parentStudent.deleteMany({ where: { OR: [mine, { parentId: id }] } });
      await tx.groupTeacher.deleteMany({ where: { teacherId: id } });
      await tx.courseApplication.deleteMany({ where: { email } });
      await tx.session.deleteMany({ where: own });
      await tx.authToken.deleteMany({ where: own });
      await tx.recoveryCode.deleteMany({ where: own });
      await tx.userRole.deleteMany({ where: own });
      await tx.user.update({ where: { id }, data: { name: 'Silinmiş hesab', email: `${id}@silinib.invalid`, passwordHash: null, emailVerifiedAt: null, lastLoginAt: null, blockedAt: new Date(), mfaSecret: null, mfaEnabledAt: null, mfaLastStep: null, mailNotices: false, mailWeekly: false } });
      await this.audit.write({ action: 'user.erased', actorId: actor.id, ip: actor.ip, target: { type: 'user', id } }, tx);
      return files;
    }, { timeout: 20_000 });
    await this.files.erase(removed.map((file) => file.id));
  }
}
