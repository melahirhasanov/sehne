'use client';

import { type BankPage, type BankRow, DIFFICULTIES, IMPORT_MAX_BYTES, type ImportResult, QUESTION_TYPES } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, download } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useQuiz } from '@/lib/use-quiz';
import { BackLink } from '../admin/form-parts';
import { LIST } from '../courses/parts';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty } from '../ui/table';
import { bare, emptyQuestion, QuestionForm, type QuestionDraft } from './question-form';
import { Rich } from './rich';

const NONE = { q: '', topic: '', tag: '', type: '', difficulty: '' };
/** Bankın süzgəci və siyahısı. Bank səhifəsi və quizin sual seçimi eyni şeydən istifadə edir. */
function useBank(size: number) {
  const [filter, setFilter] = useState(NONE);
  const [page, setPage] = useState(1);
  const search = new URLSearchParams(Object.entries({ ...filter, page: String(page), size: String(size) }).filter(([, value]) => value)).toString();
  const query = useQuery({ queryKey: ['bank', search], queryFn: () => api<BankPage>(`/teacher/bank?${search}`), placeholderData: keepPreviousData });
  return { filter, setFilter: (next: Partial<typeof NONE>) => { setPage(1); setFilter({ ...filter, ...next }); }, setPage, query, filtered: Object.values(filter).some(Boolean) };
}
type Bank = ReturnType<typeof useBank>;

function Filters({ bank: { filter, setFilter, query } }: { bank: Bank }) {
  const { q, type, level } = useQuiz();
  const all = <option value="">{q('all')}</option>;
  return (
    <form role="search" className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => event.preventDefault()}>
      <Field label={q('search')} type="search" value={filter.q} onChange={(event) => setFilter({ q: event.target.value })} />
      <SelectField label={q('topic')} value={filter.topic} onChange={(event) => setFilter({ topic: event.target.value })}>{all}{query.data?.topics.map((name) => <option key={name}>{name}</option>)}</SelectField>
      <SelectField label={q('type')} value={filter.type} onChange={(event) => setFilter({ type: event.target.value })}>{all}{QUESTION_TYPES.map((name) => <option key={name} value={name}>{type(name)}</option>)}</SelectField>
      <SelectField label={q('difficulty')} value={filter.difficulty} onChange={(event) => setFilter({ difficulty: event.target.value })}>{all}{DIFFICULTIES.map((name) => <option key={name} value={name}>{level(name)}</option>)}</SelectField>
      <SelectField label={q('tag')} value={filter.tag} onChange={(event) => setFilter({ tag: event.target.value })}>{all}{query.data?.tags.map((name) => <option key={name}>{name}</option>)}</SelectField>
    </form>
  );
}
export function QuestionLine({ question }: { question: Pick<BankRow, 'text' | 'topic' | 'difficulty' | 'tags' | 'answer'> }) {
  const { type, level } = useQuiz();
  return <span className="block min-w-0"><Rich className="line-clamp-2 text-lg font-semibold">{question.text}</Rich><span className="block text-muted">{[type(question.answer.type), question.topic, level(question.difficulty), ...question.tags.map((tag) => `#${tag}`)].filter(Boolean).join(', ')}</span></span>;
}

function Import({ onDone }: { onDone: () => Promise<unknown> }) {
  const { q } = useQuiz();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const send = async (file: File) => {
    setError(null);
    setResult(null);
    if (file.size > IMPORT_MAX_BYTES) return setError(q('importBig'));
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const next = await api<ImportResult>('/teacher/bank/import', { method: 'POST', body });
      setResult(next);
      if (next.added) await onDone();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-8 grid justify-items-start gap-4 border border-line p-5 sm:p-8">
      <h2 className="text-2xl">{q('import')}</h2>
      <p className="max-w-[65ch]">{q('importText')}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => void download('/teacher/bank/template.xlsx', `${q('templateName')}.xlsx`).catch((reason: unknown) => setError(messageOf(reason)))}>{q('template')}</Button>
        <label className="inline-flex min-h-12 items-center gap-2 bg-accent px-6 font-semibold text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">{busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}{q('chooseExcel')}<input type="file" className="sr-only" accept=".xlsx" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void send(file); }} /></label>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {result && (result.added ? <Notice tone="good">{q('imported', { count: result.added })}</Notice> : <><Notice tone="bad">{q('importFailed')}</Notice><ul className="grid gap-1">{result.errors.map((item) => <li key={item.row}><b className="nums">{q('row', { number: item.row })}</b> {item.message}</li>)}</ul></>)}
    </div>
  );
}

export function BankList() {
  const { q } = useQuiz();
  const queries = useQueryClient();
  const bank = useBank(30);
  const [importing, setImporting] = useState(false);
  return (
    <>
      <PageHead title={q('bank')} text={q('bankText')}><div className="flex flex-wrap gap-3"><Button asChild><Link href="/muellim/suallar/yeni">{q('newQuestion')}</Link></Button><Button variant="secondary" aria-expanded={importing} onClick={() => setImporting(!importing)}>{q('import')}</Button></div></PageHead>
      {importing && <Import onDone={() => queries.invalidateQueries({ queryKey: ['bank'] })} />}
      <Filters bank={bank} />
      <Loadable query={bank.query}>
        {(data) => !data.total ? <Empty title={q(bank.filtered ? 'nothingFound' : 'bankEmpty')} text={q(bank.filtered ? 'nothingFoundText' : 'bankEmptyText')} /> : (
          <>
            <p role="status" className="mb-3 text-muted">{q('questionCount', { count: data.total })}</p>
            <ul className={LIST}>{data.items.map((item) => <li key={item.id} className="border-b border-line"><Link href={`/muellim/suallar/${item.id}`} className="block py-3 hover:underline"><QuestionLine question={item} /></Link></li>)}</ul>
            <Pager data={data} onPage={bank.setPage} />
          </>
        )}
      </Loadable>
    </>
  );
}

/** Müəllim bu sualı şagirdlərin sərbəst məşqinə açır: həll orada dərhal göstərilir. */
function PracticeToggle({ id }: { id: string }) {
  const { q } = useQuiz();
  const query = useQuery({ queryKey: ['bank-question', id, 'practice'], queryFn: () => api<BankRow>(`/teacher/bank/${id}`), staleTime: 0 });
  const [error, setError] = useState<string | null>(null);
  const set = async (on: boolean) => { setError(null); await api(`/teacher/bank/${id}/practice`, { method: 'PUT', body: { on } }).then(() => query.refetch(), (reason: unknown) => setError(messageOf(reason))); };
  return query.data && <div className="mb-8 border-y border-line py-3"><Check checked={query.data.practice} onChange={(event) => void set(event.target.checked)}>{q('practice')}</Check><p className="max-w-[65ch] text-muted">{q('practiceText')}</p>{error && <Notice tone="bad" className="mt-3">{error}</Notice>}</div>;
}

export function BankQuestion({ id }: { id: string | null }) {
  const { q } = useQuiz();
  const router = useRouter();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ['bank-question', id], queryFn: async (): Promise<QuestionDraft> => (id ? api<BankRow>(`/teacher/bank/${id}`) : emptyQuestion()), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  const labels = useQuery({ queryKey: ['bank', 'size=1'], queryFn: () => api<BankPage>('/teacher/bank?size=1') });
  const done = async () => { await queries.invalidateQueries({ queryKey: ['bank'] }); router.push('/muellim/suallar'); };
  const save = async (question: QuestionDraft) => { await api(id ? `/teacher/bank/${id}` : '/teacher/bank', { method: id ? 'PUT' : 'POST', body: bare(question) }); await done(); };
  return (
    <>
      <BackLink href="/muellim/suallar">{q('bank')}</BackLink>
      <PageHead title={q(id ? 'editQuestion' : 'newQuestion')}>{id && <Confirm label={q('delete')} title={q('deleteQuestion')} text={q('deleteQuestionText')} action={async () => { await api(`/teacher/bank/${id}`, { method: 'DELETE' }); await done(); }} />}</PageHead>
      <Loadable query={query}>{(data) => <div className="max-w-4xl">{id && <PracticeToggle id={id} />}<QuestionForm initial={data} topics={labels.data?.topics} submit={q('save')} onSave={save} /></div>}</Loadable>
    </>
  );
}

/** Eyni sual iki dəfə seçilməsin deyə məzmuna görə müqayisə olunur: quizdəki sual bankdakının surətidir. */
const print = (question: Pick<BankRow, 'text' | 'answer'>) => `${question.text}|${JSON.stringify(Object.entries(question.answer).sort(([a], [b]) => a.localeCompare(b)))}`;
export function BankPicker({ taken, onAdd, onClose }: { taken: Pick<BankRow, 'text' | 'answer'>[]; onAdd: (questions: QuestionDraft[]) => void; onClose: () => void }) {
  const { q } = useQuiz();
  const bank = useBank(50);
  const [chosen, setChosen] = useState<Map<string, BankRow>>(new Map());
  const used = new Set(taken.map(print));
  // Süzgəc dəyişəndə köhnə siyahı bir an qalır: o anda seçim bağlıdır.
  const old = bank.query.isPlaceholderData;
  const toggle = (rows: BankRow[], on: boolean) => setChosen((current) => { const next = new Map(current); for (const row of rows) if (on) next.set(row.id, row); else next.delete(row.id); return next; });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border border-line p-5 sm:p-8">
      <h3 className="text-2xl">{q('fromBank')}</h3>
      <Filters bank={bank} />
      <Loadable query={bank.query}>
        {(data) => {
          const free = data.items.filter((row) => !used.has(print(row)));
          return !data.total ? <Empty title={q(bank.filtered ? 'nothingFound' : 'bankEmpty')} text={q(bank.filtered ? 'nothingFoundText' : 'bankEmptyText')} /> : (
            <div>
              {free.length > 1 && <label className="flex min-h-12 w-fit items-center gap-3 font-medium"><input type="checkbox" className="size-5" disabled={old} checked={free.every((row) => chosen.has(row.id))} onChange={(event) => toggle(free, event.target.checked)} />{q('chooseAll', { count: free.length })}</label>}
              <ul className={LIST}>{data.items.map((row) => <li key={row.id} className="border-b border-line">{used.has(print(row)) ? <div className="flex flex-wrap items-center justify-between gap-x-4 py-3"><QuestionLine question={row} /><span className="text-muted">{q('alreadyIn')}</span></div> : <label className="flex items-start gap-4 py-3"><input type="checkbox" className="mt-1.5 size-5 shrink-0" disabled={old} checked={chosen.has(row.id)} onChange={(event) => toggle([row], event.target.checked)} /><QuestionLine question={row} /></label>}</li>)}</ul>
              <Pager data={data} onPage={bank.setPage} />
            </div>
          );
        }}
      </Loadable>
      <div className="flex flex-wrap gap-3"><Button disabled={!chosen.size} onClick={() => onAdd([...chosen.values()].map((row) => ({ ...bare(row), file: row.file })))}>{q('addChosen', { count: chosen.size })}</Button><Button variant="quiet" onClick={onClose}>{q('close')}</Button></div>
    </div>
  );
}
