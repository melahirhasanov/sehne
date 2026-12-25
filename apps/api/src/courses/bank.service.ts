import { Inject, Injectable } from '@nestjs/common';
import { type bankQuerySchema, type BankPage, type BankRow, type CourseFileKind, fold, type ImportResult, isAudio, type QuestionInput } from '@sehne/shared';
import type { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { fail, notFound } from '../common/fail.js';
import { read, words } from '../events/json.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readQuestions } from './bank-import.js';
import { fileRef } from './course-files.service.js';

type Tx = Prisma.TransactionClient;
const MAX_BANK = 5000;

/** Müəllimin öz sual bankı. Başqa müəllimin sualı 404 verir. */
@Injectable()
export class BankService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(actor: Actor, query: z.output<typeof bankQuerySchema>): Promise<BankPage> {
    const where: Prisma.BankQuestionWhereInput = {
      ownerId: actor.id,
      type: query.type,
      difficulty: query.difficulty,
      ...(query.topic && { topic: query.topic }),
      ...(query.tag && { tags: { has: query.tag } }),
      AND: words(query.q).map((word) => ({ searchText: { contains: word } })),
    };
    const [rows, total, labels] = await Promise.all([
      this.prisma.bankQuestion.findMany({ where, orderBy: { id: 'desc' }, skip: (query.page - 1) * query.size, take: query.size, include: { file: true } }),
      this.prisma.bankQuestion.count({ where }),
      this.prisma.bankQuestion.findMany({ where: { ownerId: actor.id }, select: { topic: true, tags: true } }),
    ]);
    const sorted = (list: string[]) => [...new Set(list)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'az'));
    return { items: rows.map(this.row), total, page: query.page, pageSize: query.size, topics: sorted(labels.map((item) => item.topic)), tags: sorted(labels.flatMap((item) => item.tags)) };
  }

  async one(actor: Actor, id: string): Promise<BankRow> {
    const row = await this.prisma.bankQuestion.findFirst({ where: { id, ownerId: actor.id }, include: { file: true } });
    if (!row) throw notFound();
    return this.row(row);
  }

  async create(actor: Actor, question: QuestionInput) {
    return this.prisma.$transaction(async (tx) => {
      await this.room(tx, actor, 1);
      await this.assertFiles(tx, actor, [question]);
      const { id } = await tx.bankQuestion.create({ data: { ownerId: actor.id, ...this.data(question) } });
      return { id };
    });
  }

  async update(actor: Actor, id: string, question: QuestionInput) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertFiles(tx, actor, [question]);
      const { count } = await tx.bankQuestion.updateMany({ where: { id, ownerId: actor.id }, data: this.data(question) });
      if (!count) throw notFound();
    });
  }

  /** Şagirdlər zəif mövzusunu bu sualla məşq edə bilsin. */
  async setPractice(actor: Actor, id: string, on: boolean) {
    if (!(await this.prisma.bankQuestion.updateMany({ where: { id, ownerId: actor.id }, data: { practice: on } })).count) throw notFound();
  }

  async remove(actor: Actor, id: string) {
    const { count } = await this.prisma.bankQuestion.deleteMany({ where: { id, ownerId: actor.id } });
    if (!count) throw notFound();
  }

  async import(actor: Actor, file: Buffer): Promise<ImportResult> {
    const { questions, errors } = await readQuestions(file);
    if (errors.length) return { added: 0, errors: errors.slice(0, 50) };
    await this.prisma.$transaction(async (tx) => {
      await this.room(tx, actor, questions.length);
      await tx.bankQuestion.createMany({ data: questions.map((question) => ({ ownerId: actor.id, ...this.data(question) })) });
    });
    return { added: questions.length, errors: [] };
  }

  /** Sualın faylı müəllimin özünün olmalıdır, ya da artıq onun bankında və ya qrupundakı quizdə işlənməlidir. */
  async assertFiles(tx: Tx, actor: Actor, questions: readonly QuestionInput[]) {
    const ids = [...new Set(questions.flatMap((question) => question.fileId ?? []))];
    if (!ids.length) return;
    const files = await tx.courseFile.findMany({ where: { id: { in: ids }, OR: [{ ownerId: actor.id }, { bankQuestions: { some: { ownerId: actor.id } } }, { quizQuestions: { some: { quiz: { assignment: { group: { teachers: { some: { teacherId: actor.id } } } } } } } }] } });
    for (const question of questions) {
      if (!question.fileId) continue;
      const kind = files.find((file) => file.id === question.fileId)?.kind as CourseFileKind | undefined;
      if (!kind) throw fail(409, 'STALE', 'Sualın faylı artıq yoxdur. Onu yenidən yüklə', { fileId: 'Fayl tapılmadı' });
      if (kind !== 'image' && (question.answer.type === 'HOTSPOT' || !isAudio(kind))) throw fail(400, 'BAD_FILE', question.answer.type === 'HOTSPOT' ? 'Bu sual üçün şəkil lazımdır' : 'Suala yalnız şəkil və ya səs əlavə olunur', { fileId: 'Fayl uyğun deyil' });
    }
  }

  private async room(tx: Tx, actor: Actor, more: number) {
    if ((await tx.bankQuestion.count({ where: { ownerId: actor.id } })) + more > MAX_BANK) throw fail(409, 'BANK_FULL', `Bankda ən çox ${MAX_BANK} sual ola bilər. Lazım olmayanları sil`);
  }
  private data(question: QuestionInput) {
    return { type: question.answer.type, topic: question.topic, difficulty: question.difficulty, tags: question.tags, searchText: fold([question.text, question.topic, ...question.tags].join(' ')), content: question, fileId: question.fileId };
  }
  private row(this: void, row: Prisma.BankQuestionGetPayload<{ include: { file: true } }>): BankRow {
    return { ...read<QuestionInput>(row.content), id: row.id, practice: row.practice, file: row.file && fileRef(row.file), updatedAt: row.updatedAt.toISOString() };
  }
}
