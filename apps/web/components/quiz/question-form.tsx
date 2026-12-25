'use client';

import { type CourseFileRef, DIFFICULTIES, type Difficulty, type Item, QUESTION_TYPES, type QuestionAnswer, type QuestionInput, type QuestionType, quizQuestionSchema, wordsOf } from '@sehne/shared';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { type Errors, focusFirstError, useDraft } from '@/lib/use-draft';
import { useQuiz } from '@/lib/use-quiz';
import { Rows } from '../admin/form-parts';
import { FilePicker } from '../courses/files';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, SelectField, TextField } from '../ui/field';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { hasFormula } from '@/lib/formula';
import { Media, Shot } from './media';
import { Words } from './question';
import { Rich } from './rich';

export type QuestionDraft = QuestionInput & { file: CourseFileRef | null };
/** Yalnız sualın özü: bankdakı açar və fayl məlumatı göndərilmir. */
export const bare = ({ text, fileId, topic, difficulty, tags, explanation, answer }: QuestionInput): QuestionInput => ({ text, fileId, topic, difficulty, tags, explanation, answer });
export const partId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => 'abcdefghijklmnopqrstuvwxyz234567'[byte % 32]).join('');
const item = (): Item => ({ id: partId(), text: '' });
const items = (count: number) => Array.from({ length: count }, item);

/** Tip dəyişəndə yazılmış variantlar mümkün qədər qalır. */
function answerFor(type: QuestionType, old?: QuestionAnswer): QuestionAnswer {
  const options = old && 'options' in old ? old.options : old?.type === 'ORDER' ? old.items : items(4);
  switch (type) {
    case 'SINGLE': return { type, options, correct: '' };
    case 'MULTI': return { type, options, correct: [] };
    case 'TRUE_FALSE': return { type, correct: true };
    case 'SHORT': return { type, accept: [''] };
    case 'MATCH': return { type, pairs: Array.from({ length: 3 }, () => ({ id: partId(), left: '', rightId: partId(), right: '' })) };
    case 'ORDER': return { type, items: options };
    case 'GAP': return { type, source: '' };
    case 'CATEGORY': return { type, categories: Array.from({ length: 2 }, () => ({ ...item(), items: [] })) };
    case 'HOTSPOT': return { type, area: { x: 40, y: 40, w: 20, h: 20 } };
    case 'HIGHLIGHT': return { type, passage: '', correct: [] };
    default: return { type };
  }
}
export const emptyQuestion = (topic = ''): QuestionDraft => ({ text: '', fileId: null, file: null, topic, difficulty: 'MEDIUM', tags: [], explanation: '', answer: answerFor('SINGLE') });

/** Yazarkən boş sətirlər qalır, saxlayanda atılır. */
function clean({ file, ...draft }: QuestionDraft) {
  const { answer } = draft;
  const filled = <T extends { text: string }>(list: T[]) => list.filter((entry) => entry.text.trim());
  const next = (): QuestionAnswer => {
    if (answer.type === 'SINGLE' || answer.type === 'MULTI') return { ...answer, options: filled(answer.options) };
    if (answer.type === 'ORDER') return { ...answer, items: filled(answer.items) };
    if (answer.type === 'SHORT') return { ...answer, accept: answer.accept.map((text) => text.trim()).filter(Boolean) };
    if (answer.type === 'CATEGORY') return { ...answer, categories: answer.categories.map((category) => ({ ...category, items: filled(category.items) })) };
    return answer;
  };
  return { ...draft, fileId: file?.id ?? null, tags: draft.tags.map((tag) => tag.trim()).filter(Boolean), answer: next() };
}

function OptionRows({ answer, onChange, error }: { answer: Extract<QuestionAnswer, { type: 'SINGLE' | 'MULTI' }>; onChange: (answer: QuestionAnswer) => void; error?: string }) {
  const { q } = useQuiz();
  const [name] = useState(partId);
  const right = (id: string) => (answer.type === 'SINGLE' ? answer.correct === id : answer.correct.includes(id));
  const mark = (id: string, on: boolean) => onChange(answer.type === 'SINGLE' ? { ...answer, correct: id } : { ...answer, correct: on ? [...answer.correct, id] : answer.correct.filter((entry) => entry !== id) });
  const drop = (id: string) => onChange(answer.type === 'SINGLE' ? { ...answer, options: answer.options.filter((option) => option.id !== id), correct: answer.correct === id ? '' : answer.correct } : { ...answer, options: answer.options.filter((option) => option.id !== id), correct: answer.correct.filter((entry) => entry !== id) });
  return (
    <fieldset className="grid justify-items-start gap-3">
      <legend className="mb-1 font-medium">{q('options')}</legend>
      <p className="text-sm text-muted">{q(answer.type === 'SINGLE' ? 'markOne' : 'markMany')}</p>
      <ul className="grid w-full gap-2">
        {answer.options.map((option, index) => (
          <li key={option.id} className="flex items-center gap-2">
            <label className="grid size-11 shrink-0 place-items-center"><input type={answer.type === 'SINGLE' ? 'radio' : 'checkbox'} name={name} className="size-5" aria-label={q('isRight', { number: index + 1 })} checked={right(option.id)} onChange={(event) => mark(option.id, event.target.checked)} /></label>
            <input type="text" maxLength={500} aria-label={q('option', { number: index + 1 })} className="min-h-12 w-full border border-line bg-surface px-3.5 text-base" value={option.text} onChange={(event) => onChange({ ...answer, options: answer.options.map((entry) => (entry.id === option.id ? { ...entry, text: event.target.value } : entry)) })} />
            <button type="button" className="inline-grid size-11 shrink-0 place-items-center hover:bg-surface" aria-label={q('removeOption', { number: index + 1 })} onClick={() => drop(option.id)}><Trash2 aria-hidden className="size-5" /></button>
          </li>
        ))}
      </ul>
      {error && <Notice tone="bad">{error}</Notice>}
      {answer.options.length < 10 && <Button variant="secondary" onClick={() => onChange({ ...answer, options: [...answer.options, item()] })}>{q('addOption')}</Button>}
    </fieldset>
  );
}

function AnswerEditor({ value, onChange, errors }: { value: QuestionDraft; onChange: (answer: QuestionAnswer) => void; errors: Errors }) {
  const { q } = useQuiz();
  const { answer } = value;
  /** Hissənin öz sahəsi yoxdursa, ilk səhv burada görünür. */
  const first = Object.entries(errors).find(([path]) => path.startsWith('answer.'))?.[1];
  switch (answer.type) {
    case 'SINGLE':
    case 'MULTI':
      return <OptionRows answer={answer} onChange={onChange} error={first} />;
    case 'TRUE_FALSE':
      return <Choice legend={q('rightAnswer')} name="true-false" value={answer.correct ? 'true' : 'false'} onChange={(next) => onChange({ ...answer, correct: next === 'true' })} options={[{ value: 'true', label: q('true') }, { value: 'false', label: q('false') }]} />;
    case 'SHORT':
      return <TextField label={q('accepted')} hint={q('acceptedHint')} value={answer.accept.join('\n')} error={first} onChange={(event) => onChange({ ...answer, accept: event.target.value.split('\n') })} />;
    case 'OPEN':
    case 'AUDIO':
      return <p className="text-muted">{q('manualText')}</p>;
    case 'MATCH':
      return <div className="grid gap-3"><p className="font-medium">{q('pairs')}</p><Rows items={answer.pairs} onChange={(pairs) => onChange({ ...answer, pairs })} empty={q('noPairs')} add={q('addPair')} name={(_, index) => q('pair', { number: index + 1 })} create={() => ({ id: partId(), left: '', rightId: partId(), right: '' })}>{(pair, set, index) => <div className="grid gap-4 sm:grid-cols-2"><Field label={q('left')} maxLength={300} value={pair.left} error={errors[`answer.pairs.${index}.left`]} onChange={(event) => set({ left: event.target.value })} /><Field label={q('right')} maxLength={300} value={pair.right} error={errors[`answer.pairs.${index}.right`]} onChange={(event) => set({ right: event.target.value })} /></div>}</Rows>{errors['answer.pairs'] && <Notice tone="bad">{errors['answer.pairs']}</Notice>}</div>;
    case 'ORDER':
      return <div className="grid gap-3"><p className="font-medium">{q('orderRows')}</p><p className="text-sm text-muted">{q('orderHint')}</p><Rows movable items={answer.items} onChange={(next) => onChange({ ...answer, items: next })} empty={q('noOptions')} add={q('addOption')} name={(entry, index) => entry.text || q('option', { number: index + 1 })} create={item}>{(entry, set, index) => <Field label={q('option', { number: index + 1 })} maxLength={500} value={entry.text} onChange={(event) => set({ text: event.target.value })} />}</Rows>{first && <Notice tone="bad">{first}</Notice>}</div>;
    case 'GAP':
      return <TextField label={q('gapSource')} hint={q('gapHint')} maxLength={5000} value={answer.source} error={first} onChange={(event) => onChange({ ...answer, source: event.target.value })} />;
    case 'CATEGORY':
      return <div className="grid gap-3"><p className="font-medium">{q('categories')}</p><Rows items={answer.categories} onChange={(categories) => onChange({ ...answer, categories })} empty={q('noOptions')} add={q('addCategory')} name={(entry, index) => entry.text || q('category', { number: index + 1 })} create={() => ({ ...item(), items: [] })}>{(entry, set, index) => <><Field label={q('category', { number: index + 1 })} maxLength={200} value={entry.text} error={errors[`answer.categories.${index}.text`]} onChange={(event) => set({ text: event.target.value })} /><TextField label={q('categoryWords')} hint={q('perLine')} value={entry.items.map((word) => word.text).join('\n')} onChange={(event) => set({ items: event.target.value.split('\n').map((text, position) => ({ id: entry.items[position]?.id ?? partId(), text })) })} /></>}</Rows>{first && <Notice tone="bad">{first}</Notice>}</div>;
    case 'HIGHLIGHT':
      return <div className="grid gap-4"><TextField label={q('passage')} maxLength={5000} value={answer.passage} error={errors['answer.passage']} onChange={(event) => onChange({ ...answer, passage: event.target.value, correct: [] })} />{answer.passage.trim() && <div><p className="mb-1 font-medium">{q('markWords')}</p><Words words={wordsOf(answer.passage)} chosen={answer.correct} onChange={(correct) => onChange({ ...answer, correct })} /></div>}{errors['answer.correct'] && <Notice tone="bad">{errors['answer.correct']}</Notice>}</div>;
    case 'HOTSPOT': {
      const { area } = answer;
      const round = (number: number) => Math.round(number * 10) / 10;
      const set = (change: Partial<typeof area>) => onChange({ ...answer, area: { ...area, ...change } });
      return <div className="grid gap-4">{value.file?.kind === 'image' ? <><p className="text-muted">{q('areaHint')}</p><Shot file={value.file} area={area} onPick={(at) => set({ x: round(Math.min(100 - area.w, Math.max(0, at.x - area.w / 2))), y: round(Math.min(100 - area.h, Math.max(0, at.y - area.h / 2))) })} /></> : <p className="text-muted">{q('needImage')}</p>}<div className="flex flex-wrap gap-3">{(['x', 'y', 'w', 'h'] as const).map((side) => <NumberField key={side} className="w-28" label={q(`area.${side}`)} value={area[side]} error={errors[`answer.area.${side}`]} onChange={(number) => set({ [side]: number ?? Number.NaN })} />)}</div>{errors['answer.area'] && <Notice tone="bad">{errors['answer.area']}</Notice>}</div>;
    }
  }
}

/** Bir sualın redaktoru: bankda da, quizin içində də eynidir. */
export function QuestionForm({ initial, submit, onSave, onClose, topics = [] }: { initial: QuestionDraft; submit: string; onSave: (question: QuestionDraft) => Promise<unknown>; onClose?: () => void; topics?: string[] }) {
  const { q, type, level } = useQuiz();
  const { value, set, change, errors, ...draft } = useDraft(initial);
  const [topicsId] = useState(partId);
  const save = async () => { if (!(await draft.submit(quizQuestionSchema, (question) => onSave({ ...question, file: value.file }), clean(value)))) focusFirstError(); };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <SelectField label={q('type')} value={value.answer.type} onChange={(event) => set({ answer: answerFor(event.target.value as QuestionType, value.answer) })}>{QUESTION_TYPES.map((name) => <option key={name} value={name}>{type(name)}</option>)}</SelectField>
      <div className="grid gap-3"><TextField label={q('question')} hint={q('formulaHint')} maxLength={5000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />{hasFormula(value.text) && <p className="border-l-3 border-accent pl-4 text-lg"><Rich>{value.text}</Rich></p>}</div>
      <FilePicker single files={value.file ? [value.file] : []} error={errors.fileId} onChange={(next) => change((current) => ({ ...current, file: next(current.file ? [current.file] : []).at(-1) ?? null }))} />
      {value.file && value.answer.type !== 'HOTSPOT' && <Media key={value.file.id} file={value.file} />}
      <AnswerEditor key={value.answer.type} value={value} errors={errors} onChange={(answer) => set({ answer })} />
      <TextField label={q('explanation')} hint={q('explanationHint')} maxLength={3000} value={value.explanation} error={errors.explanation} onChange={(event) => set({ explanation: event.target.value })} />
      <div className="grid gap-5 sm:grid-cols-3">
        <div><Field label={q('topic')} maxLength={80} list={topicsId} hint={q('topicHint')} value={value.topic} error={errors.topic} onChange={(event) => set({ topic: event.target.value })} /><datalist id={topicsId}>{topics.map((topic) => <option key={topic} value={topic} />)}</datalist></div>
        <SelectField label={q('difficulty')} value={value.difficulty} onChange={(event) => set({ difficulty: event.target.value as Difficulty })}>{DIFFICULTIES.map((name) => <option key={name} value={name}>{level(name)}</option>)}</SelectField>
        <Field label={q('tags')} hint={q('tagsHint')} value={value.tags.join(',')} error={Object.entries(errors).find(([path]) => path.startsWith('tags'))?.[1]} onChange={(event) => set({ tags: event.target.value ? event.target.value.split(',') : [] })} />
      </div>
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap gap-3"><Button loading={draft.busy} onClick={() => void save()}>{submit}</Button>{onClose && <Button variant="quiet" onClick={onClose}>{q('close')}</Button>}</div>
    </div>
  );
}
