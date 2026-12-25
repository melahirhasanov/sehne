'use client';

import type { Achievement, AnswerValue, PracticeResult, PracticeSet, PublicQuestion, TopicRow } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Lock } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { messageOf } from '@/lib/form';
import { useDates } from '@/lib/use-dates';
import { BackLink } from '../admin/form-parts';
import { LIST } from '../courses/parts';
import { AnswerField, isAnswered, QuestionText, Solution } from '../quiz/question';
import { Rich } from '../quiz/rich';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Empty } from '../ui/table';
import { MyCertificates } from './certificates';

const practiceHref = (topic: string) => `/sagird/mesq?${new URLSearchParams({ movzu: topic })}`;

function Topics({ rows }: { rows: TopicRow[] }) {
  const t = useTranslations('progress');
  if (!rows.length) return <p className="text-muted">{t('topicsEmpty')}</p>;
  return (
    <ul className={LIST}>
      {rows.map((row) => (
        <li key={row.topic} className="grid items-center gap-x-8 gap-y-3 border-b border-line py-4 sm:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="text-lg font-semibold break-words">{row.topic}</span><span className="nums font-semibold">{row.percent}%</span></p>
            <div aria-hidden className="mt-2 h-2 bg-surface"><div className="h-full bg-accent" style={{ width: `${row.percent}%` }} /></div>
            <p className="mt-2 text-muted">{row.weak && <span className="mr-3 inline-flex items-center gap-1.5 font-medium text-warn"><CircleAlert aria-hidden className="size-4" />{t('weak')}</span>}{t('answers', { count: row.answers })}{row.practiced && `. ${t('practiced', { count: row.practiced.answers, percent: row.practiced.percent })}`}</p>
          </div>
          {row.questions > 0 ? <Button asChild variant={row.weak ? 'primary' : 'secondary'}><Link href={practiceHref(row.topic)} aria-label={t('practiceNamed', { topic: row.topic })}>{t('practice')}</Link></Button> : <p className="text-muted">{t('noQuestions')}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Şagirdlər bir-biri ilə müqayisə olunmur: hər kəs yalnız öz yolunu görür. */
export function ProgressPage() {
  const t = useTranslations('progress');
  const { day } = useDates();
  const awards = useQuery({ queryKey: ['achievements'], queryFn: () => api<Achievement[]>('/student/achievements') });
  const topics = useQuery({ queryKey: ['topics'], queryFn: () => api<TopicRow[]>('/student/topics') });
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Section title={t('topics')} text={t('topicsText')}><Loadable query={topics}>{(rows) => <Topics rows={rows} />}</Loadable></Section>
      <Section title={t('awards')} text={t('awardsText')}>
        <Loadable query={awards}>
          {(rows) => (
            <ul className="grid gap-x-8 border-t border-line sm:grid-cols-2">
              {rows.map((row) => {
                const Icon = row.earnedAt ? Check : Lock;
                return (
                  <li key={row.key} className="grid grid-cols-[2.75rem_1fr] items-start gap-4 border-b border-line py-4">
                    <span aria-hidden className={cn('grid size-11 place-items-center', row.earnedAt ? 'bg-accent text-on-accent' : 'border border-line text-muted')}><Icon className="size-5" /></span>
                    <div className="min-w-0"><h3 className="font-body text-lg font-semibold tracking-normal [font-stretch:normal]">{t(`award.${row.key}`)}</h3><p>{t(`awardText.${row.key}`)}</p><p className={cn('nums mt-1', row.earnedAt ? 'font-medium text-good' : 'text-muted')}>{row.earnedAt ? t('earned', { date: day(row.earnedAt) }) : row.goal > 1 ? t('soFar', { now: row.now, goal: row.goal }) : t('notYet')}</p></div>
                  </li>
                );
              })}
            </ul>
          )}
        </Loadable>
      </Section>
      <MyCertificates />
    </>
  );
}

function Practice({ set, again }: { set: PracticeSet; again: () => void }) {
  const t = useTranslations('progress');
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState<AnswerValue>(null);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queries = useQueryClient();
  const question = set.questions[index] as PublicQuestion | undefined;
  if (!question) {
    const right = scores.filter((share) => share === 1).length;
    return <div className="grid justify-items-start gap-5"><h2 className="text-4xl">{t('finished')}</h2><p className="text-lg">{t('finishedText', { right, total: scores.length })}</p><div className="flex flex-wrap gap-3"><Button onClick={again}>{t('again')}</Button><Button asChild variant="secondary"><Link href="/sagird/nailiyyetler">{t('toTopics')}</Link></Button></div></div>;
  }
  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api<PracticeResult>(`/student/practice/${question.id}`, { method: 'POST', body: { value } });
      setResult(next);
      setScores([...scores, next.share]);
      void queries.invalidateQueries({ queryKey: ['topics'] });
      void queries.invalidateQueries({ queryKey: ['achievements'] });
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  const next = () => {
    setIndex(index + 1);
    setValue(null);
    setResult(null);
    window.scrollTo({ top: 0 });
  };
  return (
    <div key={question.id} className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <p className="nums text-muted">{t('questionOf', { number: index + 1, total: set.questions.length })}</p>
      <QuestionText heading="h2" id="practice-question" question={question} />
      <fieldset disabled={result !== null} className="min-w-0"><AnswerField question={question} value={value} file={null} labelledBy="practice-question" onChange={(answer) => { if (!result) { setValue(answer); setError(null); } }} /></fieldset>
      {error && <Notice tone="bad">{error}</Notice>}
      <div role="status" className="grid gap-4">
        {result && <><p className={cn('flex items-center gap-2 text-xl font-semibold', result.share === 1 ? 'text-good' : 'text-warn')}>{result.share === 1 ? <Check aria-hidden className="size-6" /> : <CircleAlert aria-hidden className="size-6" />}{t(result.share === 1 ? 'right' : result.share > 0 ? 'partly' : 'wrong')}</p>{result.share < 1 && <div className="text-lg"><p className="text-muted">{t('rightAnswer')}</p><Solution answer={result.solution.answer} file={null} /></div>}{result.solution.explanation && <p className="max-w-[70ch]"><b>{t('explanation')}: </b><Rich>{result.solution.explanation}</Rich></p>}</>}
      </div>
      <div>{result ? <Button autoFocus onClick={next}>{t(index + 1 < set.questions.length ? 'nextQuestion' : 'finish')}</Button> : <Button loading={busy} disabled={!isAnswered(value)} onClick={() => void check()}>{t('check')}</Button>}</div>
    </div>
  );
}

export function PracticePage({ topic }: { topic: string }) {
  const t = useTranslations('progress');
  const [round, setRound] = useState(0);
  const query = useQuery({ queryKey: ['practice', topic, round], queryFn: () => api<PracticeSet>(`/student/practice?${new URLSearchParams({ topic })}`), enabled: topic !== '', staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false });
  return (
    <>
      <BackLink href="/sagird/nailiyyetler">{t('toTopics')}</BackLink>
      <PageHead title={topic || t('practice')} text={t('practiceText')} />
      {topic ? <Loadable query={query}>{(set) => <Practice key={round} set={set} again={() => setRound(round + 1)} />}</Loadable> : <Empty title={t('noTopic')} text={t('noTopicText')} />}
    </>
  );
}
