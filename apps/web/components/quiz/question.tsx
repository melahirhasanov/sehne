'use client';

import { type AnswerValue, type CourseFileRef, gapAnswers, type Item, type PublicQuestion, type QuestionAnswer, wordsOf, GAP } from '@sehne/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { hasFormula } from '@/lib/formula';
import { useQuiz } from '@/lib/use-quiz';
import { move } from '../admin/form-parts';
import { LIST } from '../courses/parts';
import { Field, TextField } from '../ui/field';
import { NumberField } from '../ui/number-field';
import { Media, type Point, Recorder, Shot, Sound } from './media';
import { Rich } from './rich';

const letter = (index: number) => String.fromCharCode(65 + index);
const record = (value: AnswerValue) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, string>) : {});
const list = (value: AnswerValue) => (Array.isArray(value) ? value : []);
const point = (value: AnswerValue) => (value !== null && typeof value === 'object' && 'x' in value ? (value as Point) : null);
export const isAnswered = (value: AnswerValue | undefined) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length) && !(typeof value === 'object' && !Array.isArray(value) && !Object.values(value).some((item) => item !== ''));

export function QuestionText({ question, heading: Tag = 'p', id }: { question: Pick<PublicQuestion, 'text' | 'file' | 'type'>; heading?: 'p' | 'h2' | 'h3'; id?: string }) {
  return <div className="grid justify-items-start gap-4"><Tag id={id} tabIndex={Tag === 'h2' ? -1 : undefined} className="font-body max-w-[60ch] text-xl leading-normal font-semibold tracking-normal outline-none [font-stretch:normal] sm:text-2xl"><Rich>{question.text}</Rich></Tag>{question.file && question.type !== 'HOTSPOT' && <Media file={question.file} />}</div>;
}

const OPTION = 'flex min-h-13 items-center gap-3 border border-line px-4 py-2 text-lg has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink';
function Options({ question, options, multiple, chosen, onPick }: { question: string; options: { id: string; text: string }[]; multiple?: boolean; chosen: (id: string) => boolean; onPick: (id: string, on: boolean) => void }) {
  return <div className="grid max-w-2xl gap-2">{options.map((option) => <label key={option.id} className={OPTION}><input type={multiple ? 'checkbox' : 'radio'} name={question} className="size-5 shrink-0 accent-current" checked={chosen(option.id)} onChange={(event) => onPick(option.id, event.target.checked)} /><Rich>{option.text}</Rich></label>)}</div>;
}

/** Uyğunlaşdırma və kateqoriya: hər söz üçün siyahıdan seçim. Sürükləmək lazım deyil, klaviatura və telefonda eyni işləyir. */
function Pairs({ left, options, value, onChange }: { left: Item[]; options: Item[]; value: Record<string, string>; onChange: (value: AnswerValue) => void }) {
  const { q } = useQuiz();
  // Siyahının içində formula göstərmək olmur: hərflə seçilir.
  const legend = options.some((option) => hasFormula(option.text) || option.text.length > 60);
  return (
    <div className="grid gap-5">
      {legend && <ul className="grid gap-1 text-lg">{options.map((option, index) => <li key={option.id}><span className="font-bold">{letter(index)}. </span><Rich>{option.text}</Rich></li>)}</ul>}
      <ul className={LIST}>{left.map((item) => <li key={item.id} className="grid items-center gap-x-6 gap-y-2 border-b border-line py-3 sm:grid-cols-2"><Rich className="text-lg font-medium">{item.text}</Rich><select aria-label={item.text} className="min-h-12 w-full border border-line bg-surface px-3.5 text-base" value={value[item.id] ?? ''} onChange={(event) => onChange({ ...value, [item.id]: event.target.value })}><option value="">{q('choose')}</option>{options.map((option, index) => <option key={option.id} value={option.id}>{legend ? letter(index) : option.text}</option>)}</select></li>)}</ul>
    </div>
  );
}

function Order({ options, value, onChange }: { options: Item[]; value: AnswerValue; onChange: (value: AnswerValue) => void }) {
  const { q } = useQuiz();
  const order = Array.isArray(value) ? (value as string[]) : options.map((option) => option.id);
  const button = 'inline-grid size-11 place-items-center hover:bg-surface disabled:text-line';
  return (
    <ol className={cn(LIST, 'max-w-2xl')}>
      {order.map((id, index) => {
        const name = options.find((option) => option.id === id)?.text ?? '';
        return <li key={id} className="flex items-center gap-3 border-b border-line py-1"><span className="nums w-7 font-bold">{index + 1}.</span><Rich className="flex-1 text-lg">{name}</Rich><button type="button" className={button} aria-label={q('moveUp', { name })} disabled={!index} onClick={() => onChange(move(order, index, index - 1))}><ArrowUp aria-hidden className="size-5" /></button><button type="button" className={button} aria-label={q('moveDown', { name })} disabled={index === order.length - 1} onClick={() => onChange(move(order, index, index + 1))}><ArrowDown aria-hidden className="size-5" /></button></li>;
      })}
    </ol>
  );
}

export function Words({ words, chosen, onChange }: { words: string[]; chosen: number[]; onChange: (chosen: number[]) => void }) {
  return <p className="max-w-[65ch] text-xl leading-loose">{words.map((word, index) => <Fragment key={index}><button type="button" aria-pressed={chosen.includes(index)} className="min-h-11 px-1 hover:underline aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-on-accent" onClick={() => onChange(chosen.includes(index) ? chosen.filter((item) => item !== index) : [...chosen, index])}>{word}</button> </Fragment>)}</p>;
}

/** Şagirdin cavab sahəsi. Bütün sual tipləri buradadır. */
export function AnswerField({ question, value, file, onChange, labelledBy }: { question: PublicQuestion; value: AnswerValue; file: CourseFileRef | null; onChange: (value: AnswerValue, file?: CourseFileRef | null) => void; labelledBy: string }) {
  const { q } = useQuiz();
  const body = (): ReactNode => {
    switch (question.type) {
      case 'SINGLE':
        return <Options question={question.id} options={question.options} chosen={(id) => value === id} onPick={(id) => onChange(id)} />;
      case 'MULTI':
        return <><p className="mb-3 text-muted">{q('multiHint')}</p><Options multiple question={question.id} options={question.options} chosen={(id) => list(value).includes(id)} onPick={(id, on) => onChange(on ? [...(list(value) as string[]), id] : (list(value) as string[]).filter((item) => item !== id))} /></>;
      case 'TRUE_FALSE':
        return <Options question={question.id} options={[{ id: 'true', text: q('true') }, { id: 'false', text: q('false') }]} chosen={(id) => String(value) === id} onPick={(id) => onChange(id === 'true')} />;
      case 'SHORT':
        return <Field className="max-w-lg" label={q('answer')} autoComplete="off" maxLength={500} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} />;
      case 'OPEN':
        return <TextField label={q('answer')} rows={8} maxLength={20_000} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} />;
      case 'AUDIO':
        return <Recorder file={file} onChange={(next) => onChange(next?.id ?? null, next)} />;
      case 'MATCH':
      case 'CATEGORY':
        return <Pairs left={question.left} options={question.options} value={record(value)} onChange={onChange} />;
      case 'ORDER':
        return <Order options={question.options} value={value} onChange={onChange} />;
      case 'GAP':
        return <div className="max-w-[65ch] text-lg leading-[3.25rem] whitespace-pre-line">{question.parts.map((part, index) => <Fragment key={index}>{index > 0 && <input type="text" autoComplete="off" spellCheck={false} maxLength={300} aria-label={q('gap', { number: index })} className="mx-1 min-h-11 w-44 max-w-full border border-line bg-surface px-3 text-base" value={record(value)[index - 1] ?? ''} onChange={(event) => onChange({ ...record(value), [index - 1]: event.target.value })} />}<Rich>{part}</Rich></Fragment>)}</div>;
      case 'HIGHLIGHT':
        return <><p className="mb-3 text-muted">{q('wordsHint')}</p><Words words={question.words} chosen={list(value) as number[]} onChange={onChange} /></>;
      case 'HOTSPOT': {
        const at = point(value);
        const set = (change: Partial<Point>) => { const next = { x: 50, y: 50, ...at, ...change }; if (Number.isFinite(next.x) && Number.isFinite(next.y)) onChange({ x: Math.min(100, Math.max(0, next.x)), y: Math.min(100, Math.max(0, next.y)) }); };
        return <div className="grid gap-4"><p className="text-muted">{q('pointHint')}</p>{question.file && <Shot file={question.file} pin={at} onPick={onChange} />}{at && <div className="flex gap-3"><NumberField className="w-28" label={q('fromLeft')} value={at.x} onChange={(x) => set({ x: x ?? 0 })} /><NumberField className="w-28" label={q('fromTop')} value={at.y} onChange={(y) => set({ y: y ?? 0 })} /></div>}</div>;
      }
    }
  };
  return <div role="group" aria-labelledby={labelledBy}>{body()}</div>;
}

const Lines = ({ items }: { items: string[] }) => <ul className="grid gap-1">{items.map((item, index) => <li key={index}><Rich>{item}</Rich></li>)}</ul>;
const Marked = ({ words, chosen }: { words: string[]; chosen: readonly (string | number)[] }) => <p className="max-w-[65ch] leading-loose">{words.map((word, index) => <Fragment key={index}>{chosen.includes(index) ? <mark className="bg-accent px-1 font-bold text-on-accent">{word}</mark> : word} </Fragment>)}</p>;

/** Şagirdin verdiyi cavab, yalnız oxumaq üçün. */
export function Given({ question, value, file }: { question: PublicQuestion; value: AnswerValue; file: CourseFileRef | null }) {
  const { q } = useQuiz();
  if (!isAnswered(value)) return <p className="text-muted">{q('noAnswer')}</p>;
  const name = (id: string | number | undefined) => question.options.find((option) => option.id === id)?.text ?? '–';
  switch (question.type) {
    case 'SINGLE':
      return <Lines items={[name(value as string)]} />;
    case 'MULTI':
      return <Lines items={list(value).map(name)} />;
    case 'TRUE_FALSE':
      return <p>{q(value ? 'true' : 'false')}</p>;
    case 'SHORT':
    case 'OPEN':
      return <p className="max-w-[70ch] break-words whitespace-pre-line">{value as string}</p>;
    case 'AUDIO':
      return file ? <Sound file={file} /> : null;
    case 'MATCH':
    case 'CATEGORY':
      return <Lines items={question.left.map((item) => `${item.text}: ${name(record(value)[item.id])}`)} />;
    case 'ORDER':
      return <Lines items={list(value).map((id, index) => `${index + 1}. ${name(id)}`)} />;
    case 'GAP':
      return <p className="max-w-[65ch] leading-loose whitespace-pre-line">{question.parts.map((part, index) => <Fragment key={index}>{index > 0 && <b className="border-b-2 border-current px-1">{record(value)[index - 1] || '–'}</b>}<Rich>{part}</Rich></Fragment>)}</p>;
    case 'HIGHLIGHT':
      return <Marked words={question.words} chosen={list(value)} />;
    case 'HOTSPOT':
      return question.file ? <Shot file={question.file} pin={point(value)} /> : null;
  }
}

/** Düzgün cavab. Şagirdə yalnız hamı bitirəndən və müəllim açandan sonra gəlir. */
export function Solution({ answer, file }: { answer: QuestionAnswer; file: CourseFileRef | null }) {
  const { q } = useQuiz();
  switch (answer.type) {
    case 'SINGLE':
      return <Lines items={answer.options.filter((option) => option.id === answer.correct).map((option) => option.text)} />;
    case 'MULTI':
      return <Lines items={answer.options.filter((option) => answer.correct.includes(option.id)).map((option) => option.text)} />;
    case 'TRUE_FALSE':
      return <p>{q(answer.correct ? 'true' : 'false')}</p>;
    case 'SHORT':
      return <p>{answer.accept.join(q('or'))}</p>;
    case 'OPEN':
    case 'AUDIO':
      return <p className="text-muted">{q('manual')}</p>;
    case 'MATCH':
      return <Lines items={answer.pairs.map((pair) => `${pair.left}: ${pair.right}`)} />;
    case 'ORDER':
      return <Lines items={answer.items.map((item, index) => `${index + 1}. ${item.text}`)} />;
    case 'CATEGORY':
      return <Lines items={answer.categories.map((category) => `${category.text}: ${category.items.map((item) => item.text).join(', ')}`)} />;
    case 'GAP': {
      const gaps = gapAnswers(answer.source);
      return <p className="max-w-[65ch] leading-loose whitespace-pre-line">{answer.source.replace(GAP, '\u0000').split('\u0000').map((part, index) => <Fragment key={index}>{index > 0 && <b className="border-b-2 border-current px-1">{gaps[index - 1]!.join(q('or'))}</b>}<Rich>{part}</Rich></Fragment>)}</p>;
    }
    case 'HIGHLIGHT':
      return <Marked words={wordsOf(answer.passage)} chosen={answer.correct} />;
    case 'HOTSPOT':
      return file ? <Shot file={file} area={answer.area} /> : null;
  }
}
