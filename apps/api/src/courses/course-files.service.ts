import { createHmac, timingSafeEqual } from 'node:crypto';
import { extname } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { CourseFileKind, CourseFileRef, FileNote, MarkedFile } from '@sehne/shared';
import sharp from 'sharp';
import type { Actor } from '../access/actor.js';
import { fail, forbidden, notFound } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ENV, type Env } from '../config/env.js';
import { read } from '../events/json.js';
import type { CourseFile, Prisma } from '../generated/prisma/client.js';
import { FileStore } from '../media/file-store.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MembershipService } from './membership.service.js';

type Tx = Prisma.TransactionClient;
type Target = { materialId: string } | { assignmentId: string } | { submissionId: string };
const LINK_SECONDS = 5 * 60;
const TYPES: Record<CourseFileKind, { ext: string; mime: string }> = {
  pdf: { ext: '.pdf', mime: 'application/pdf' },
  image: { ext: '.jpg', mime: 'image/jpeg' },
  word: { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  excel: { ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  powerpoint: { ext: '.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  audio: { ext: '.mp3', mime: 'audio/mpeg' },
  webm: { ext: '.webm', mime: 'audio/webm' },
  m4a: { ext: '.m4a', mime: 'audio/mp4' },
};
const badFile = () => fail(400, 'BAD_FILE', 'Bu fayl qəbul olunmur. PDF, Word, Excel, PowerPoint, şəkil və ya MP3 seç', { file: 'Fayl qəbul olunmur' });

/** Tip faylın adına yox, məzmununa görə müəyyən olunur. */
export function sniff(data: Buffer): Exclude<CourseFileKind, 'image'> | 'maybe-image' | null {
  const head = data.subarray(0, 12).toString('latin1');
  if (head.startsWith('%PDF-')) return 'pdf';
  if (head.startsWith('PK\x03\x04')) {
    // Makrolu sənəd kompüterdə kod işlədə bilər.
    if (data.includes('vbaProject.bin')) return null;
    return data.includes('word/document.xml') ? 'word' : data.includes('xl/workbook.') ? 'excel' : data.includes('ppt/presentation.xml') ? 'powerpoint' : null;
  }
  if (head.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
  if (head.slice(4, 8) === 'ftyp') return 'm4a';
  if (head.startsWith('ID3') || (data[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(data[1]!))) return 'audio';
  if (head.startsWith('\xff\xd8\xff') || head.startsWith('\x89PNG') || (head.startsWith('RIFF') && head.endsWith('WEBP'))) return 'maybe-image';
  return null;
}

export const fileRef = (file: CourseFile): CourseFileRef => ({ id: file.id, name: file.name, size: file.size, kind: file.kind as CourseFileKind });
export const markedFile = (file: CourseFile, withNotes: boolean): MarkedFile => ({ ...fileRef(file), notes: withNotes ? read<FileNote[]>(file.notes) : [] });
export const FILES = { orderBy: { id: 'asc' } } as const;

/** Kurs faylları. Ünvanı bilmək kifayət deyil: hər açılışda üzvlük yoxlanır və 5 dəqiqəlik imzalı link verilir. */
@Injectable()
export class CourseFilesService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly members: MembershipService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(FileStore) private readonly store: FileStore,
  ) {}

  async upload(actor: Actor, file: { buffer: Buffer; originalname: string }): Promise<CourseFileRef> {
    if (!actor.roles.includes('TEACHER') && !actor.roles.includes('STUDENT')) throw forbidden();
    await this.limits.hit('course-file', actor.id, 100, 60);
    const type = sniff(file.buffer);
    if (!type) throw badFile();
    let data = file.buffer;
    if (type === 'maybe-image') {
      // Şagirdin şəklindən yer (GPS) və cihaz məlumatı silinir, yan çəkilən vərəq düzəlir.
      data = await sharp(data, { limitInputPixels: 60_000_000, failOn: 'error' }).autoOrient().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer().catch(() => {
        throw badFile();
      });
    }
    const kind = type === 'maybe-image' ? 'image' : type;
    // Brauzer adı UTF-8 göndərir, multer onu latin1 kimi oxuyur.
    const utf8 = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const original = utf8.includes('\ufffd') ? file.originalname : utf8;
    const base = original.slice(0, original.length - extname(original).length).replace(/[\\/:*?"<>|\p{C}]+/gu, ' ').trim().slice(0, 120) || 'fayl';
    const row = await this.prisma.courseFile.create({ data: { ownerId: actor.id, name: base + TYPES[kind].ext, kind, size: data.length } });
    try {
      await this.store.save(`course/${row.id}`, data);
    } catch (error) {
      await this.prisma.courseFile.delete({ where: { id: row.id } });
      throw error;
    }
    return fileRef(row);
  }

  /** Yalnız istifadəçinin öz yüklədiyi, hələ heç yerə bağlanmayan fayl qoşulur. Siyahıdan çıxan fayl boşda qalır və sonra silinir. */
  async attach(tx: Tx, actor: Actor, ids: string[], target: Target) {
    await tx.courseFile.updateMany({ where: { ...target, id: { notIn: ids } }, data: { materialId: null, assignmentId: null, submissionId: null } });
    const present = await tx.courseFile.count({ where: { ...target, id: { in: ids } } });
    const { count } = await tx.courseFile.updateMany({ where: { id: { in: ids }, ownerId: actor.id, materialId: null, assignmentId: null, submissionId: null }, data: target });
    if (present + count !== ids.length) throw fail(409, 'STALE', 'Fayllardan biri artıq yoxdur. Onu siyahıdan çıxar və yenidən yüklə', { fileIds: 'Fayl tapılmadı' });
  }

  async link(actor: Actor, id: string) {
    const file = await this.prisma.courseFile.findUnique({ where: { id }, include: { material: true, assignment: true, submission: { include: { assignment: true } }, answers: { include: { attempt: { include: { quiz: { include: { assignment: true } } } } } }, quizQuestions: { include: { quiz: { include: { assignment: true } } } } } });
    if (!file) throw notFound();
    if (file.submission) {
      if (file.submission.studentId === actor.id) await this.members.student(actor, file.submission.assignment.groupId);
      else await this.members.teacher(actor, file.submission.assignment.groupId);
    } else if (file.assignment) {
      const { role } = await this.members.member(actor, file.assignment.groupId);
      if (role === 'student' && !file.assignment.publishedAt) throw notFound();
    } else if (file.material) await this.members.member(actor, file.material.groupId);
    else if (file.ownerId !== actor.id && !(await this.inQuiz(actor, file))) throw notFound();
    const expires = Math.floor(Date.now() / 1000) + LINK_SECONDS;
    return { url: `/api/v1/course-files/open/${file.id}.${expires}.${this.sign(file.id, expires)}` };
  }

  /** Sualın şəkli və səsi: qrupun müəlliminə, həmin quizə başlamış şagirdə. Şagirdin səs yazısı: yalnız müəllimə. */
  private async inQuiz(actor: Actor, file: { answers: { attempt: { quiz: { assignment: { groupId: string } } } }[]; quizQuestions: { quizId: string; quiz: { assignment: { groupId: string } } }[] }) {
    const groups = [...file.answers.map((item) => item.attempt.quiz), ...file.quizQuestions.map((item) => item.quiz)].map((quiz) => quiz.assignment.groupId);
    if (actor.roles.includes('TEACHER') && (await this.prisma.groupTeacher.count({ where: { teacherId: actor.id, groupId: { in: groups } } }))) return true;
    return (await this.prisma.attempt.count({ where: { studentId: actor.id, quizId: { in: file.quizQuestions.map((item) => item.quizId) }, quiz: { assignment: { group: { enrollments: { some: { studentId: actor.id, leftAt: null } } } } } } })) > 0;
  }

  async open(token: string) {
    const [id = '', expires = '', signature = ''] = token.split('.');
    const expected = Buffer.from(this.sign(id, Number(expires)));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw notFound();
    if (Number(expires) * 1000 < Date.now()) throw fail(410, 'LINK_EXPIRED', 'Linkin vaxtı bitib. Səhifəyə qayıt və faylı yenidən aç');
    const file = await this.prisma.courseFile.findUnique({ where: { id } });
    if (!file) throw notFound();
    const kind = file.kind as CourseFileKind;
    await this.store.ready(`course/${file.id}`);
    return { path: this.store.path(`course/${file.id}`), name: file.name, mime: TYPES[kind].mime, inline: kind === 'image' };
  }

  /** Bir gün heç nəyə bağlanmayan fayl silinir. */
  async sweep() {
    const loose = { materialId: null, assignmentId: null, submissionId: null, bankQuestions: { none: {} }, quizQuestions: { none: {} }, answers: { none: {} } };
    const old = await this.prisma.courseFile.findMany({ where: { ...loose, createdAt: { lt: new Date(Date.now() - 86_400_000) } }, take: 100, select: { id: true } });
    for (const { id } of old) {
      const { count } = await this.prisma.courseFile.deleteMany({ where: { id, ...loose } });
      if (count) await this.store.remove(`course/${id}`);
    }
  }

  /** Bazadan silinən faylların özü. */
  async erase(ids: string[]) {
    for (const id of ids) await this.store.remove(`course/${id}`);
  }

  private sign(id: string, expires: number) {
    return createHmac('sha256', this.env.AUTH_SECRET).update(`course-file:${id}:${expires}`).digest('base64url');
  }
}
