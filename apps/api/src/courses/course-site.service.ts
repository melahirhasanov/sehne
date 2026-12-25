import { Inject, Injectable } from '@nestjs/common';
import { type AdminCoursePage, type ApplicationInput, type ApplicationRow, type ApplicationStatus, type CourseCard, type CoursePageData, type CoursePageInput, EMPTY_TEXT, type Locale, type Localized, pick } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { explain, freeSlug } from '../events/slug.js';
import { image, mediaRow, read, text, translatedIn } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { enroll } from './courses-admin.service.js';
import { PERSON } from './gradebook.service.js';

const day = (date: Date) => date.toISOString().slice(0, 10);
const today = () => new Date(new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10));
const current = () => ({ archivedAt: null, endsOn: { gte: today() } }) satisfies Prisma.CourseGroupWhereInput;
const WITH = () => ({ cover: true, course: { include: { groups: { where: current(), orderBy: { startsOn: 'asc' }, include: { rules: { orderBy: [{ weekday: 'asc' }, { start: 'asc' }] }, teachers: { include: { teacher: PERSON } } } } } } }) satisfies Prisma.CoursePageInclude;
type Row = Prisma.CoursePageGetPayload<{ include: ReturnType<typeof WITH> }>;
const shown = { visible: true, course: { archivedAt: null } } satisfies Prisma.CoursePageWhereInput;

const card = (row: Row, locale: Locale): CourseCard => ({ slug: row.slug, title: text(row.title, locale), summary: text(row.summary, locale), cover: image(row.cover, locale), price: row.price, ageFrom: row.ageFrom, startsOn: row.course.groups[0] ? day(row.course.groups[0].startsOn) : null });

/** Kursların açıq səhifəsi və müraciətlər. */
@Injectable()
export class CourseSiteService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(locale: Locale): Promise<CourseCard[]> {
    const rows = await this.prisma.coursePage.findMany({ where: shown, include: WITH(), orderBy: { slug: 'asc' }, take: 200 });
    // Yaxında başlayan və ya davam edən qrupu olanlar əvvəl gəlir.
    return rows.map((row) => card(row, locale)).sort((a, b) => (a.startsOn ?? '9').localeCompare(b.startsOn ?? '9') || a.title.localeCompare(b.title, locale));
  }
  async page(slug: string, locale: Locale): Promise<CoursePageData> {
    const row = await this.prisma.coursePage.findFirst({ where: { ...shown, slug }, include: WITH() });
    if (!row) throw notFound();
    const { course } = row;
    return {
      ...card(row, locale),
      body: text(row.body, locale),
      program: read<Localized[]>(row.program).map((item) => pick(item, locale)),
      certificates: course.certificates ? { pass: course.passPercent, diploma: course.diplomaPercent } : null,
      groups: course.groups.map((group) => ({ startsOn: day(group.startsOn), endsOn: day(group.endsOn), schedule: group.rules.map(({ weekday, start, end }) => ({ weekday, start, end })), teachers: group.teachers.map((item) => item.teacher.name).sort() })),
      translated: locale === 'az' || translatedIn(row.title, row.summary, row.body).includes(locale),
    };
  }
  async sitemap() {
    const rows = await this.prisma.coursePage.findMany({ where: shown });
    return rows.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString(), locales: translatedIn(row.title, row.summary, row.body) }));
  }

  async apply(slug: string, { lang, ...input }: ApplicationInput) {
    const page = await this.prisma.coursePage.findFirst({ where: { ...shown, slug } });
    if (!page) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const { id } = await tx.courseApplication.create({ data: { ...input, locale: lang, courseId: page.courseId } });
      await tx.mailJob.create({ data: { kind: 'application', data: { applicationId: id } } });
    });
  }

  // Admin

  async admin(courseId: string): Promise<AdminCoursePage> {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, include: { page: { include: { cover: true } } } });
    if (!course) throw notFound();
    const { page } = course;
    return {
      name: course.name,
      cover: page?.cover ? mediaRow(page.cover) : null,
      rules: { certificates: course.certificates, passPercent: course.passPercent, diplomaPercent: course.diplomaPercent },
      page: page
        ? { visible: page.visible, slug: page.slug, title: read(page.title), summary: read(page.summary), body: read(page.body), program: read(page.program), ageFrom: page.ageFrom, price: page.price, coverId: page.coverId }
        : { visible: false, slug: await freeSlug(course.name, 'kurs', async (slug) => (await this.prisma.coursePage.count({ where: { slug } })) > 0), title: { ...EMPTY_TEXT, az: course.name }, summary: { ...EMPTY_TEXT, az: course.description.slice(0, 300) }, body: EMPTY_TEXT, program: [], ageFrom: null, price: null, coverId: null },
    };
  }
  async save(actor: Actor, courseId: string, input: CoursePageInput) {
    await this.prisma
      .$transaction(async (tx) => {
        if (!(await tx.course.count({ where: { id: courseId } }))) throw notFound();
        await tx.coursePage.upsert({ where: { courseId }, create: { ...input, courseId }, update: input });
        await this.audit.write({ action: 'course.page', actorId: actor.id, ip: actor.ip, target: { type: 'course', id: courseId }, after: { slug: input.slug, visible: input.visible, price: input.price } }, tx);
      })
      .catch(explain({ unique: ['slug', 'Bu ünvan başqa kursdadır'], reference: 'Seçilən şəkil artıq yoxdur, yenidən yüklə' }));
  }

  async applications(): Promise<ApplicationRow[]> {
    const rows = await this.prisma.courseApplication.findMany({ include: { course: { include: { groups: { where: current(), orderBy: { startsOn: 'asc' } } } } }, orderBy: { id: 'desc' }, take: 500 });
    return rows.map(({ course, createdAt, ...row }) => ({ id: row.id, status: row.status, name: row.name, age: row.age, email: row.email, phone: row.phone, message: row.message, locale: row.locale, course: { id: course.id, name: course.name }, createdAt: createdAt.toISOString(), groups: course.groups.map((group) => ({ id: group.id, name: group.name })) }));
  }
  async setStatus(actor: Actor, id: string, status: Exclude<ApplicationStatus, 'ACCEPTED'>) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === 'ACCEPTED') throw fail(409, 'ALREADY_ACCEPTED', 'Şagird artıq qrupa əlavə olunub');
      await tx.courseApplication.update({ where: { id }, data: { status } });
      await this.audit.write({ action: 'application.status', actorId: actor.id, ip: actor.ip, target: { type: 'application', id }, before: { name: row.name, status: row.status }, after: { status } }, tx);
    });
  }
  private async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "CourseApplication" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.courseApplication.findUnique({ where: { id } });
    if (!row) throw notFound();
    return row;
  }

  /** Müraciəti qrupa keçirir. Hesabı yoxdursa, yaradılır və dəvət linki poçtuna gedir. */
  async accept(actor: Actor, id: string, groupId: string) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === 'ACCEPTED') throw fail(409, 'ALREADY_ACCEPTED', 'Şagird artıq qrupa əlavə olunub');
      const group = await tx.courseGroup.findFirst({ where: { id: groupId, courseId: row.courseId, ...current() } });
      if (!group) throw fail(400, 'VALIDATION_FAILED', 'Qrupu siyahıdan seç', { groupId: 'Qrupu siyahıdan seç' });
      let user = await tx.user.findUnique({ where: { email: row.email }, include: { roles: true } });
      if (user?.blockedAt) throw fail(409, 'ACCOUNT_BLOCKED', 'Bu e-poçtla hesab bloklanıb');
      if (user && !user.roles.some((role) => role.roleKey === 'STUDENT')) throw fail(409, 'NOT_STUDENT', 'Bu e-poçtda başqa rollu hesab var. Əvvəl ona şagird rolu ver və ya başqa e-poçt istə');
      if (!user) {
        user = await tx.user.create({ data: { name: row.name, email: row.email, roles: { create: { roleKey: 'STUDENT' } } }, include: { roles: true } });
        await tx.mailJob.create({ data: { kind: 'invite', data: { userId: user.id } } });
        await this.audit.write({ action: 'user.created', actorId: actor.id, ip: actor.ip, target: { type: 'user', id: user.id }, after: { name: row.name, email: row.email, roles: ['STUDENT'] } }, tx);
      }
      if (await enroll(tx, groupId, user.id)) await this.audit.write({ action: 'group.student_added', actorId: actor.id, ip: actor.ip, target: { type: 'group', id: groupId }, after: { name: user.name } }, tx);
      await tx.courseApplication.update({ where: { id }, data: { status: 'ACCEPTED' } });
      await this.audit.write({ action: 'application.status', actorId: actor.id, ip: actor.ip, target: { type: 'application', id }, before: { name: row.name, status: row.status }, after: { status: 'ACCEPTED' } }, tx);
    });
  }
}
