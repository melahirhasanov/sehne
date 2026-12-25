import { randomInt } from 'node:crypto';
import { type AnswerValue, type CourseFileRef, gapAnswers, GAP, isManual, type Item, type PublicQuestion, type QuestionInput, type QuestionStats, type QuizAnalysis, wordsOf } from '@sehne/shared';

/**
 * Suallar: şagirdə göstərilən forma, cavabın yoxlanması və balı. Bazaya toxunmur.
 * Düzgün cavab bu fayldan kənara yalnız müəllimə və imtahan bitəndən sonra çıxır.
 */
export type LayoutRow = { id: string; order: string[] };
export type Row = { id: string; points: number; question: QuestionInput; file: CourseFileRef | null };

export function shuffle<T>(list: readonly T[]): T[] {
  const next = [...list];
  for (let index = next.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [next[index], next[other]] = [next[other]!, next[index]!];
  }
  return next;
}

/** Variantların bu şagirdə göstərilən sırası. Uyğunlaşdırma, ardıcıllıq və kateqoriya həmişə qarışdırılır, yoxsa sıra cavabı deyərdi. */
export function orderOf({ answer }: QuestionInput, shuffled: boolean): string[] {
  switch (answer.type) {
    case 'SINGLE':
    case 'MULTI': {
      const ids = answer.options.map((option) => option.id);
      return shuffled ? shuffle(ids) : ids;
    }
    case 'MATCH':
      return shuffle(answer.pairs.map((pair) => pair.rightId));
    case 'CATEGORY':
      return shuffle(answer.categories.flatMap((category) => category.items.map((item) => item.id)));
    case 'ORDER': {
      const right = answer.items.map((item) => item.id);
      const mixed = shuffle(right);
      // Təsadüfən düzgün sıra alınsa, bir addım sürüşdürülür.
      return mixed.every((id, index) => id === right[index]) ? [...mixed.slice(1), mixed[0]!] : mixed;
    }
    default:
      return [];
  }
}

const pick = (items: readonly Item[], order: readonly string[]): Item[] => order.flatMap((id) => items.filter((item) => item.id === id).map((item) => ({ id: item.id, text: item.text })));

/** Yalnız burada adı yazılan hissələr brauzerə gedir. */
export function publicQuestion({ id, points, question, file }: Row, order: readonly string[]): PublicQuestion {
  const { answer } = question;
  const view: PublicQuestion = { id, type: answer.type, text: question.text, file, points, options: [], left: [], parts: [], words: [] };
  if (answer.type === 'SINGLE' || answer.type === 'MULTI') view.options = pick(answer.options, order);
  if (answer.type === 'ORDER') view.options = pick(answer.items, order);
  if (answer.type === 'MATCH') {
    view.options = pick(answer.pairs.map((pair) => ({ id: pair.rightId, text: pair.right })), order);
    view.left = answer.pairs.map((pair) => ({ id: pair.id, text: pair.left }));
  }
  if (answer.type === 'CATEGORY') {
    view.options = answer.categories.map((category) => ({ id: category.id, text: category.text }));
    view.left = pick(answer.categories.flatMap((category) => category.items), order);
  }
  if (answer.type === 'GAP') view.parts = answer.source.replace(GAP, '\u0000').split('\u0000');
  if (answer.type === 'HIGHLIGHT') view.words = wordsOf(answer.passage);
  return view;
}

const isRecord = (value: AnswerValue): value is Record<string, string> => value !== null && typeof value === 'object' && !Array.isArray(value) && !('x' in value && typeof value.x === 'number');
/** Suala uyğun olmayan cavab undefined, boş cavab null olur. */
export function cleanAnswer({ answer }: QuestionInput, value: AnswerValue): AnswerValue | undefined {
  if (value === null || value === '' || (Array.isArray(value) && !value.length)) return null;
  const choose = (left: string[], right: string[]) => {
    if (!isRecord(value) || Object.entries(value).some(([key, chosen]) => !left.includes(key) || (chosen !== '' && !right.includes(chosen)))) return undefined;
    const filled = Object.entries(value).filter(([, chosen]) => chosen !== '');
    return filled.length ? Object.fromEntries(filled) : null;
  };
  const list = (allowed: readonly (string | number)[]) => (Array.isArray(value) && new Set(value).size === value.length && value.every((item) => allowed.includes(item)) ? value : undefined);
  switch (answer.type) {
    case 'SINGLE':
      return typeof value === 'string' && answer.options.some((option) => option.id === value) ? value : undefined;
    case 'MULTI':
      return list(answer.options.map((option) => option.id));
    case 'TRUE_FALSE':
      return typeof value === 'boolean' ? value : undefined;
    case 'SHORT':
      return typeof value === 'string' && value.length <= 500 ? value.trim() || null : undefined;
    case 'OPEN':
      return typeof value === 'string' ? value.trim() || null : undefined;
    case 'AUDIO':
      return typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value) ? value : undefined;
    case 'MATCH':
      return choose(answer.pairs.map((pair) => pair.id), answer.pairs.map((pair) => pair.rightId));
    case 'CATEGORY':
      return choose(answer.categories.flatMap((category) => category.items.map((item) => item.id)), answer.categories.map((category) => category.id));
    case 'ORDER':
      return Array.isArray(value) && value.length === answer.items.length ? list(answer.items.map((item) => item.id)) : undefined;
    case 'GAP': {
      const count = gapAnswers(answer.source).length;
      if (!isRecord(value) || Object.keys(value).some((key) => !/^\d+$/.test(key) || Number(key) >= count)) return undefined;
      const filled = Object.entries(value).filter(([, text]) => text.trim());
      return filled.length ? Object.fromEntries(filled) : null;
    }
    case 'HOTSPOT':
      return typeof value === 'object' && !Array.isArray(value) && typeof value.x === 'number' && typeof value.y === 'number' ? { x: value.x, y: value.y } : undefined;
    case 'HIGHLIGHT':
      return list(wordsOf(answer.passage).map((_, index) => index));
  }
}

/** Böyük hərf, artıq boşluq, dırnaq növü və sondakı nöqtə səhv sayılmır. "3,5" və "3.5" eynidir. */
export function plain(text: string): string {
  const value = text.replace(/[İIı]/g, 'i').toLowerCase().normalize('NFC').replace(/[‘’ʼ`´]/g, "'").replace(/[“”«»„]/g, '"').replace(/\s+/g, ' ').trim().replace(/(?<=\S)[.!?]+$/, '');
  return /^[-+]?\d+[.,]\d+$/.test(value) ? String(Number(value.replace(',', '.'))) : value;
}
const matches = (given: string, accepted: readonly string[]) => accepted.some((text) => plain(text) === plain(given));

/** 0-1 arası pay. null: müəllim yoxlamalıdır. Səhv seçim düzgün seçimi azaldır, yoxsa hamısını seçmək tam bal verərdi. */
export function scoreAnswer({ answer }: QuestionInput, value: AnswerValue): number | null {
  if (value === null) return 0;
  const chosen = (correct: readonly (string | number)[]) => {
    const given = value as (string | number)[];
    const right = given.filter((item) => correct.includes(item)).length;
    return Math.max(0, (right - (given.length - right)) / correct.length);
  };
  const share = (rows: readonly boolean[]) => rows.filter(Boolean).length / rows.length;
  switch (answer.type) {
    case 'OPEN':
    case 'AUDIO':
      return null;
    case 'SINGLE':
    case 'TRUE_FALSE':
      return Number(value === answer.correct);
    case 'MULTI':
    case 'HIGHLIGHT':
      return chosen(answer.correct);
    case 'SHORT':
      return Number(matches(value as string, answer.accept));
    case 'MATCH': {
      // Sağ tərəfdə eyni söz iki dəfə yazılıbsa, hansının seçildiyi fərq etmir.
      const text = (rightId: string | undefined) => answer.pairs.find((pair) => pair.rightId === rightId)?.right;
      return share(answer.pairs.map((pair) => text((value as Record<string, string>)[pair.id]) === pair.right));
    }
    case 'CATEGORY':
      return share(answer.categories.flatMap((category) => category.items.map((item) => (value as Record<string, string>)[item.id] === category.id)));
    case 'ORDER':
      return share(answer.items.map((item, index) => (value as string[])[index] === item.id));
    case 'GAP':
      return share(gapAnswers(answer.source).map((accepted, index) => matches((value as Record<string, string>)[index] ?? '', accepted)));
    case 'HOTSPOT': {
      const { x, y } = value as { x: number; y: number };
      const { area } = answer;
      return Number(x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h);
    }
  }
}
export const pointsFor = (row: Pick<Row, 'points' | 'question'>, value: AnswerValue): number | null => {
  const share = scoreAnswer(row.question, value);
  return share === null ? null : Math.round(share * row.points * 100) / 100;
};

export type Graded = { questionId: string; value: AnswerValue; points: number | null };
/** Cəhdin balı. Yoxlanmamış açıq cavab varsa, null. Cavabsız sual 0-dır. */
export function attemptPoints(layout: readonly LayoutRow[], answers: readonly Graded[]): number | null {
  const own = layout.map(({ id }) => answers.find((answer) => answer.questionId === id));
  if (own.some((answer) => answer && answer.value !== null && answer.points === null)) return null;
  return Math.round(own.reduce((sum, answer) => sum + (answer?.points ?? 0), 0) * 100) / 100;
}

const wrongParts = ({ answer }: QuestionInput, value: AnswerValue): string[] => {
  if (value === null) return [];
  if (answer.type === 'SINGLE' || answer.type === 'MULTI') return answer.options.filter((option) => (Array.isArray(value) ? value.includes(option.id) && !answer.correct.includes(option.id) : value === option.id && value !== answer.correct)).map((option) => option.text);
  if (answer.type === 'TRUE_FALSE') return value === answer.correct ? [] : [value ? 'Doğru' : 'Yanlış'];
  if (answer.type === 'SHORT') return matches(value as string, answer.accept) ? [] : [plain(value as string)];
  if (answer.type === 'GAP') return gapAnswers(answer.source).flatMap((accepted, index) => { const given = (value as Record<string, string>)[index]; return given && !matches(given, accepted) ? [plain(given)] : []; });
  return [];
};

/** Hər sual üzrə orta nəticə, ən çox rast gəlinən səhv və mövzular. */
export function analyse(rows: readonly Row[], attempts: readonly { layout: readonly LayoutRow[]; answers: readonly Graded[] }[]): QuizAnalysis {
  const questions = rows.map((row): QuestionStats => {
    const seen = attempts.filter((attempt) => attempt.layout.some(({ id }) => id === row.id)).map((attempt) => attempt.answers.find((answer) => answer.questionId === row.id) ?? { questionId: row.id, value: null, points: 0 });
    const checked = seen.filter((answer) => answer.value === null || answer.points !== null);
    const counts = new Map<string, number>();
    for (const answer of seen) for (const text of wrongParts(row.question, answer.value)) counts.set(text, (counts.get(text) ?? 0) + 1);
    const [top] = [...counts].sort((a, b) => b[1] - a[1]);
    const earned = checked.reduce((sum, answer) => sum + (answer.points ?? 0), 0);
    return { id: row.id, text: row.question.text, type: row.question.answer.type, topic: row.question.topic, count: seen.length, percent: checked.length ? Math.round((earned / (checked.length * row.points)) * 1000) / 10 : null, right: checked.filter((answer) => (answer.points ?? 0) >= row.points).length, wrong: top && !isManual(row.question.answer.type) ? { text: top[0], count: top[1] } : null };
  }).filter((item) => item.count > 0);
  const names = [...new Set(questions.filter((item) => item.topic && item.percent !== null).map((item) => item.topic))];
  return {
    attempts: attempts.length,
    questions,
    topics: names.map((topic) => {
      const own = questions.filter((item) => item.topic === topic && item.percent !== null);
      const count = own.reduce((sum, item) => sum + item.count, 0);
      return { topic, count: own.length, percent: Math.round((own.reduce((sum, item) => sum + item.percent! * item.count, 0) / count) * 10) / 10 };
    }).sort((a, b) => a.percent - b.percent),
  };
}
