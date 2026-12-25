import { type AnswerValue, type QuestionAnswer, type QuestionInput, quizQuestionSchema } from '@sehne/shared';
import { describe, expect, it } from 'vitest';
import { analyse, attemptPoints, cleanAnswer, orderOf, plain, pointsFor, publicQuestion, scoreAnswer } from '../src/courses/questions.js';

const p = (letter: string) => letter.repeat(8);
const item = (letter: string, text = letter) => ({ id: p(letter), text });
const ask = (answer: QuestionAnswer, extra: Partial<QuestionInput> = {}): QuestionInput => ({ text: 'Sual', fileId: null, topic: 'Mövzu', difficulty: 'EASY', tags: [], explanation: 'gizli izah', answer, ...extra });
const score = (answer: QuestionAnswer, value: AnswerValue) => scoreAnswer(ask(answer), value);

const single: QuestionAnswer = { type: 'SINGLE', options: [item('a'), item('b'), item('c')], correct: p('b') };
const multi: QuestionAnswer = { type: 'MULTI', options: [item('a'), item('b'), item('c'), item('d')], correct: [p('a'), p('b')] };
const short: QuestionAnswer = { type: 'SHORT', accept: ["I'm fine", '3,5'] };
const match: QuestionAnswer = { type: 'MATCH', pairs: [{ id: p('a'), left: 'cat', rightId: p('x'), right: 'heyvan' }, { id: p('b'), left: 'dog', rightId: p('y'), right: 'heyvan' }, { id: p('c'), left: 'pen', rightId: p('z'), right: 'əşya' }] };
const order: QuestionAnswer = { type: 'ORDER', items: [item('a'), item('b'), item('c'), item('d')] };
const gap: QuestionAnswer = { type: 'GAP', source: "I [have been|'ve been] to London [twice]." };
const category: QuestionAnswer = { type: 'CATEGORY', categories: [{ id: p('m'), text: 'Meyvə', items: [item('a', 'apple')] }, { id: p('n'), text: 'Heyvan', items: [item('b', 'cat'), item('c', 'dog'), item('d', 'cow')] }] };
const hotspot: QuestionAnswer = { type: 'HOTSPOT', area: { x: 10, y: 20, w: 30, h: 10 } };
const highlight: QuestionAnswer = { type: 'HIGHLIGHT', passage: 'She go to school', correct: [1] };
const all: QuestionAnswer[] = [single, multi, { type: 'TRUE_FALSE', correct: true }, short, { type: 'OPEN' }, match, order, gap, category, hotspot, highlight, { type: 'AUDIO' }];

describe('sualların yoxlanması', () => {
  it('hər tipin balı', () => {
    expect([score(single, p('b')), score(single, p('a')), score(single, null)]).toEqual([1, 0, 0]);
    expect([score({ type: 'TRUE_FALSE', correct: false }, false), score({ type: 'TRUE_FALSE', correct: false }, true)]).toEqual([1, 0]);
    expect([score(multi, [p('b'), p('a')]), score(multi, [p('a')]), score(multi, [p('a'), p('c')])]).toEqual([1, 0.5, 0]);
    // Hamısını seçmək heç nə vermir
    expect(score(multi, [p('a'), p('b'), p('c'), p('d')])).toBe(0);
    expect([score(short, ' i’M  FINE. '), score(short, '3.5'), score(short, 'fine')]).toEqual([1, 1, 0]);
    // Eyni sözlü iki cavabın hansının seçildiyi fərq etmir
    expect(score(match, { [p('a')]: p('y'), [p('b')]: p('x'), [p('c')]: p('z') })).toBe(1);
    expect(score(match, { [p('a')]: p('z') })).toBe(0);
    expect(score(order, [p('a'), p('b'), p('d'), p('c')])).toBe(0.5);
    expect([score(gap, { 0: "'VE BEEN", 1: 'twice' }), score(gap, { 1: 'twice' })]).toEqual([1, 0.5]);
    expect(score(category, { [p('a')]: p('m'), [p('b')]: p('n'), [p('c')]: p('m') })).toBe(0.5);
    expect([score(hotspot, { x: 10, y: 30 }), score(hotspot, { x: 41, y: 25 })]).toEqual([1, 0]);
    expect([score(highlight, [1]), score(highlight, [0, 1])]).toEqual([1, 0]);
    expect([score({ type: 'OPEN' }, 'mətn'), score({ type: 'OPEN' }, null)]).toEqual([null, 0]);
  });
  it('İ, I və ı yazılışı cavabı səhv etmir', () => {
    expect(new Set(['İSTANBUL', 'istanbul', 'Istanbul', 'ıstanbul'].map(plain)).size).toBe(1);
  });
  it('şagirdə gedən sualda düzgün cavab yoxdur', () => {
    for (const answer of all) {
      const question = ask(answer);
      const view = publicQuestion({ id: 'q', points: 1, question, file: null }, orderOf(question, true));
      expect(Object.keys(view).sort()).toEqual(['file', 'id', 'left', 'options', 'parts', 'points', 'text', 'type', 'words']);
      const json = JSON.stringify(view);
      for (const secret of ['gizli', 'correct', 'accept', 'been', 'twice', 'fine', 'area', 'rightId']) expect(json, answer.type).not.toContain(secret);
      if (answer.type === 'CATEGORY') expect(json).not.toContain('items');
    }
  });
  it('ardıcıllıq heç vaxt düzgün sıra ilə göstərilmir', () => {
    const two = ask({ type: 'ORDER', items: [item('a'), item('b')] });
    for (let turn = 0; turn < 50; turn++) expect(orderOf(two, false)).toEqual([p('b'), p('a')]);
  });
  it('suala aid olmayan cavab qəbul olunmur, boş cavab null olur', () => {
    const clean = (answer: QuestionAnswer, value: AnswerValue) => cleanAnswer(ask(answer), value);
    expect([clean(single, p('z')), clean(multi, [p('a'), p('a')]), clean(order, [p('a')]), clean(highlight, [9]), clean(gap, { 5: 'x' }), clean(match, { [p('a')]: p('b') }), clean(hotspot, 'x'), clean({ type: 'AUDIO' }, 'x')]).toEqual(Array(8).fill(undefined));
    expect([clean(short, '  '), clean(multi, []), clean(gap, { 0: ' ' }), clean(match, { [p('a')]: '' })]).toEqual([null, null, null, null]);
    expect(clean(hotspot, { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
  it('cəhdin cəmi: yoxlanmamış açıq cavab varsa, bal hələ yoxdur', () => {
    const layout = [{ id: '1', order: [] }, { id: '2', order: [] }, { id: '3', order: [] }];
    expect(pointsFor({ points: 2, question: ask(order) }, [p('b'), p('a'), p('c'), p('d')])).toBe(1);
    expect(attemptPoints(layout, [{ questionId: '1', value: 'x', points: 1.5 }, { questionId: '2', value: 'x', points: null }])).toBeNull();
    expect(attemptPoints(layout, [{ questionId: '1', value: 'x', points: 1.5 }, { questionId: '2', value: null, points: null }])).toBe(1.5);
  });
  it('analiz: faiz, ən çox seçilən səhv və mövzular', () => {
    const rows = [{ id: '1', points: 1, question: ask(single, { topic: 'A' }), file: null }, { id: '2', points: 2, question: ask({ type: 'TRUE_FALSE', correct: true }, { topic: 'B' }), file: null }];
    const attempt = (value: AnswerValue, right: AnswerValue) => ({ layout: [{ id: '1', order: [] }, { id: '2', order: [] }], answers: rows.map((row, index) => ({ questionId: row.id, value: index ? right : value, points: pointsFor(row, index ? right : value) })) });
    const result = analyse(rows, [attempt(p('a'), true), attempt(p('a'), true), attempt(p('c'), false), attempt(p('b'), null)]);
    expect(result.questions).toMatchObject([{ percent: 25, right: 1, count: 4, wrong: { text: 'a', count: 2 } }, { percent: 50, wrong: { text: 'Yanlış', count: 1 } }]);
    expect(result.topics).toEqual([{ topic: 'A', percent: 25, count: 1 }, { topic: 'B', percent: 50, count: 1 }]);
  });
  it('yarımçıq sual saxlanmır', () => {
    const bad: QuestionAnswer[] = [{ ...single, correct: '' }, { ...multi, correct: [] }, { type: 'GAP', source: 'boşluq yoxdur' }, { ...hotspot, area: { x: 90, y: 0, w: 20, h: 20 } }, { ...highlight, correct: [40] }, { type: 'SHORT', accept: [] }];
    for (const answer of bad) expect(quizQuestionSchema.safeParse(ask(answer)).success, answer.type).toBe(false);
    for (const answer of all.filter((entry) => entry.type !== 'HOTSPOT')) expect(quizQuestionSchema.safeParse(ask(answer)).success, answer.type).toBe(true);
  });
});
