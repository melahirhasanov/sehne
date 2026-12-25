import { randomBytes } from 'node:crypto';
import { type Difficulty, fold, type ImportResult, type QuestionAnswer, type QuestionInput, quizQuestionSchema, wordsOf } from '@sehne/shared';
import { readSheet } from 'read-excel-file/node';
import writeExcelFile, { type SheetData } from 'write-excel-file/node';
import { fail } from '../common/fail.js';

const HEAD = ['Növ', 'Sual', 'Mövzu', 'Çətinlik', 'Etiketlər', 'Düzgün cavab', 'İzah', ...Array.from({ length: 10 }, (_, index) => `Variant ${index + 1}`)];
const MAX_ROWS = 500;
const LEVEL: Record<string, Difficulty> = { asan: 'EASY', orta: 'MEDIUM', cetin: 'HARD', '': 'MEDIUM' };
export const partId = () => Array.from(randomBytes(8), (byte) => 'abcdefghijklmnopqrstuvwxyz234567'[byte % 32]).join('');
class RowError extends Error {}

const split = (text: string, mark: string) => text.split(mark).map((part) => part.trim()).filter(Boolean);
const pair = (text: string, mark: string): [string, string] => {
  const at = text.indexOf(mark);
  if (at < 1) throw new RowError(`"${text}" yazılışında "${mark}" işarəsi yoxdur`);
  return [text.slice(0, at).trim(), text.slice(at + 1).trim()];
};

function answerOf(kind: string, correct: string, variants: string[]): QuestionAnswer {
  const options = variants.map((text) => ({ id: partId(), text }));
  /** "1, 3": variantın nömrəsi */
  const chosen = () => split(correct.replace('.', ','), ',').map((part) => {
    const option = options[Number(part) - 1];
    if (!option) throw new RowError(`Düzgün cavabda variantın nömrəsini yaz, "${part}" tapılmadı`);
    return option.id;
  });
  switch (kind) {
    case 'tek secim':
      if (chosen().length !== 1) throw new RowError('Düzgün cavabda bir variantın nömrəsini yaz');
      return { type: 'SINGLE', options, correct: chosen()[0]! };
    case 'cox secim':
      return { type: 'MULTI', options, correct: chosen() };
    case 'dogru/yanlis': {
      const value = fold(correct);
      if (value !== 'dogru' && value !== 'yanlis') throw new RowError('Düzgün cavabda "doğru" və ya "yanlış" yaz');
      return { type: 'TRUE_FALSE', correct: value === 'dogru' };
    }
    case 'qisa cavab':
      return { type: 'SHORT', accept: split(correct, '|') };
    case 'aciq cavab':
      return { type: 'OPEN' };
    case 'sesli cavab':
      return { type: 'AUDIO' };
    case 'uygunlasdirma':
      return { type: 'MATCH', pairs: variants.map((text) => { const [left, right] = pair(text, '='); return { id: partId(), left, rightId: partId(), right }; }) };
    case 'ardicilliq':
      return { type: 'ORDER', items: options };
    case 'bosluq':
      return { type: 'GAP', source: variants[0] ?? '' };
    case 'kateqoriya':
      return { type: 'CATEGORY', categories: variants.map((text) => { const [name, items] = pair(text, ':'); return { id: partId(), text: name, items: split(items, ';').map((item) => ({ id: partId(), text: item })) }; }) };
    case 'metnde qeyd': {
      // "She [go] to school": mötərizədəki sözlər düzgün cavabdır.
      let inside = false;
      const correctWords: number[] = [];
      wordsOf(variants[0] ?? '').forEach((word, index) => {
        if (word.includes('[')) inside = true;
        if (inside) correctWords.push(index);
        if (word.includes(']')) inside = false;
      });
      return { type: 'HIGHLIGHT', passage: (variants[0] ?? '').replace(/[[\]]/g, ''), correct: correctWords };
    }
    default:
      throw new RowError('Növ tanınmadı. Şablondakı adlardan birini yaz');
  }
}

/** Bir sətir səhvdirsə, heç nə əlavə olunmur və bütün səhvlər sətir nömrəsi ilə qayıdır. */
export async function readQuestions(file: Buffer): Promise<{ questions: QuestionInput[]; errors: ImportResult['errors'] }> {
  const rows = file.subarray(0, 4).toString('latin1') === 'PK\x03\x04' ? await readSheet(file).catch(() => null) : null;
  if (!rows) throw fail(400, 'BAD_FILE', 'Fayl oxunmadı. Excel (.xlsx) faylı seç', { file: 'Excel faylı seç' });
  const text = (value: unknown) => (value === null || value === undefined ? '' : typeof value === 'boolean' ? (value ? 'doğru' : 'yanlış') : String(value).trim());
  if (HEAD.slice(0, 7).some((name, index) => fold(text(rows[0]?.[index])) !== fold(name))) throw fail(400, 'BAD_FILE', 'Sütunlar şablona uyğun deyil. Şablonu yüklə və sualları ora köçür', { file: 'Şablona uyğun deyil' });
  const body = rows.slice(1).map((cells, index) => ({ row: index + 2, cells: cells.map(text) })).filter(({ cells }) => cells.some(Boolean));
  if (!body.length) throw fail(400, 'BAD_FILE', 'Faylda sual yoxdur', { file: 'Faylda sual yoxdur' });
  if (body.length > MAX_ROWS) throw fail(400, 'BAD_FILE', `Bir faylda ən çox ${MAX_ROWS} sual ola bilər`, { file: `Ən çox ${MAX_ROWS} sual` });
  const questions: QuestionInput[] = [];
  const errors: ImportResult['errors'] = [];
  for (const { row, cells } of body) {
    const [kind = '', question = '', topic = '', level = '', tags = '', correct = '', explanation = '', ...variants] = cells;
    try {
      const difficulty = LEVEL[fold(level)];
      if (!difficulty) throw new RowError('Çətinlik: asan, orta və ya çətin yaz');
      const parsed = quizQuestionSchema.safeParse({ text: question, fileId: null, topic, difficulty, tags: split(tags, ','), explanation, answer: answerOf(fold(kind), correct, variants.filter(Boolean)) });
      if (parsed.success) questions.push(parsed.data);
      else errors.push({ row, message: parsed.error.issues[0]!.message });
    } catch (error) {
      if (!(error instanceof RowError)) throw error;
      errors.push({ row, message: error.message });
    }
  }
  return { questions, errors };
}

export function templateXlsx(): Promise<Buffer> {
  const samples = [
    ['Tək seçim', 'She ___ to school every day.', 'Present Simple', 'asan', 'qrammatika, A2', '2', 'He, she, it ilə felə -s artırılır.', 'go', 'goes', 'going'],
    ['Çox seçim', 'Hansılar feldir?', 'Söz növləri', 'orta', '', '1, 3', '', 'run', 'table', 'write'],
    ['Doğru/yanlış', 'London is in England.', 'Ölkələr', 'asan', '', 'doğru', ''],
    ['Qısa cavab', '"Go" felinin keçmiş forması', 'Past Simple', 'asan', '', 'went', ''],
    ['Açıq cavab', 'Yay tətilindən 5 cümlə yaz', 'Yazı', 'orta', '', '', ''],
    ['Uyğunlaşdırma', 'Sözləri tərcümə ilə birləşdir', 'Lüğət', 'asan', '', '', '', 'book = kitab', 'pen = qələm'],
    ['Ardıcıllıq', 'Cümləni qur (variantları düzgün sıra ilə yaz)', 'Söz sırası', 'orta', '', '', '', 'I', 'have', 'been', 'there'],
    ['Boşluq', 'Boşluqları doldur', 'Present Perfect', 'orta', '', '', '', "I [have been|'ve been] to London [twice]."],
    ['Kateqoriya', 'Sözləri qruplara ayır', 'Lüğət', 'asan', '', '', '', 'Meyvə: apple; pear', 'Heyvan: cat; dog'],
    ['Mətndə qeyd', 'Səhv sözü tap', 'Present Simple', 'orta', '', '', '', 'She [go] to school.'],
    ['Səsli cavab', 'Özünü 1 dəqiqəyə təqdim et', 'Danışıq', 'orta', '', '', ''],
  ];
  const data: SheetData = [HEAD.map((value) => ({ value, type: String, fontWeight: 'bold' as const })), ...samples.map((row) => row.map((value) => (value ? { value, type: String } : null)))];
  return writeExcelFile(data, { sheet: 'Suallar', columns: HEAD.map((_, index) => ({ width: index === 1 ? 44 : 18 })), stickyRowsCount: 1 }).toBuffer();
}
