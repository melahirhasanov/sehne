'use client';

import { askSchema, type LiveQuestion, stageRoom, type StageView } from '@sehne/shared';
import { ArrowBigUp, Check, Clock, MessageCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, ApiFailure } from '@/lib/api';
import { focusFirstError } from '@/lib/use-draft';
import { useLive } from '@/lib/use-live';
import { useProblem } from '@/lib/use-problem';
import { Button } from '../ui/button';
import { Field, TextField } from '../ui/field';
import { Notice } from '../ui/notice';
import { PollBallot } from './poll';

function Ask({ path, moderated, onSent }: { path: string; moderated: boolean; onSent: () => Promise<void> }) {
  const t = useTranslations('live');
  const explain = useProblem();
  const [value, setValue] = useState({ text: '', name: '' });
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = askSchema.safeParse(value);
    if (!parsed.success) {
      setError(t('empty'));
      return focusFirstError();
    }
    setBusy(true);
    setFailure(null);
    setSent(false);
    try {
      await api(`${path}/questions`, { method: 'POST', body: parsed.data });
      setValue({ ...value, text: '' });
      setSent(true);
      await onSent();
    } catch (reason) {
      if (reason instanceof ApiFailure && reason.code === 'VALIDATION_FAILED') setError(t('empty'));
      else setFailure(explain(reason));
    }
    setBusy(false);
  };
  return (
    <form noValidate onSubmit={(event) => void send(event)} className="grid gap-4">
      <TextField label={t('ask')} rows={3} maxLength={300} value={value.text} error={error} onChange={(event) => { setValue({ ...value, text: event.target.value }); setError(undefined); setSent(false); }} />
      <Field label={t('name')} autoComplete="name" maxLength={60} value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} />
      <p className="text-muted">{t('anonymous')}</p>
      <div role="status">{sent && <Notice tone="good">{t(moderated ? 'sentWaiting' : 'sent')}</Notice>}</div>
      {failure && <Notice tone="bad">{failure}</Notice>}
      <Button type="submit" loading={busy} className="justify-self-start">{t('send')}</Button>
    </form>
  );
}

function Question({ item, onVote }: { item: LiveQuestion; onVote?: (on: boolean) => void }) {
  const t = useTranslations('live');
  const state = ({ WAITING: ['waiting', Clock, 'text-warn'], ON_SCREEN: ['onScreen', MessageCircle, 'text-accent'], ANSWERED: ['answered', Check, 'text-good'] } as const)[item.status as 'WAITING'];
  const Icon = state?.[1];
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-4 border-t border-line py-4">
      <div className="min-w-0">
        <p className="text-lg break-words whitespace-pre-line">{item.text}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 text-muted"><span>{item.name || t('anon')}{item.mine && ` (${t('mine')})`}</span>{state && Icon && <span className={`inline-flex items-center gap-1.5 font-medium ${state[2]}`}><Icon aria-hidden className="size-4" />{t(state[0])}</span>}</p>
      </div>
      {item.status !== 'WAITING' && (
        <button type="button" aria-pressed={item.voted} aria-label={`${t('upvote', { text: item.text })}. ${t('votes', { count: item.votes })}`} disabled={!onVote || item.mine} onClick={() => onVote?.(!item.voted)} className="nums inline-flex min-h-12 min-w-16 items-center justify-center gap-1 border border-line px-3 text-lg font-semibold hover:bg-surface disabled:border-transparent disabled:text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent">
          <ArrowBigUp aria-hidden className="size-5" />{item.votes}
        </button>
      )}
    </li>
  );
}

export function StagePage({ slug, initial, embedded }: { slug: string; initial: StageView; /** Onlayn görüşün yan panelində */ embedded?: boolean }) {
  const t = useTranslations('live');
  const locale = useLocale();
  const explain = useProblem();
  const path = `/events/${encodeURIComponent(slug)}/live`;
  const { data, stale, refresh } = useLive(stageRoom(slug), useCallback(() => api<StageView>(`${path}?lang=${locale}`), [path, locale]), initial, 1500);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (url: string, body: object) => {
    setBusy(true);
    setFailure(null);
    await api(url, { method: 'PUT', body }).catch((error: unknown) => setFailure(explain(error)));
    await refresh();
    setBusy(false);
  };
  return (
    <div className={embedded ? 'p-4' : 'mx-auto max-w-3xl'}>
      {!embedded && <><Link href={`/tedbirler/${slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('back')}</Link><h1 className="mt-4 text-4xl break-words sm:text-6xl">{data.title}</h1><p className="mt-3 text-xl">{t('title')}</p></>}
      <div aria-live="polite" className="mt-6 grid gap-3 empty:mt-0">{stale && <Notice tone="bad">{t('stale')}</Notice>}{failure && <Notice tone="bad">{failure}</Notice>}{!data.open && <Notice>{t('over')}</Notice>}</div>
      {data.polls.length > 0 && <section className="mt-8"><h2 className="mb-4 text-3xl">{t('polls')}</h2>{data.polls.map((poll) => <PollBallot key={poll.id} poll={poll} busy={busy} onVote={(option) => void act(`${path}/polls/${poll.id}/vote`, { option })} />)}</section>}
      {data.open && <div className="mt-8">{data.questionsOpen ? <Ask path={path} moderated={data.moderated} onSent={refresh} /> : <Notice>{t('askOff')}</Notice>}</div>}
      <section className="mt-10"><h2 className="mb-4 text-3xl">{t('questions')}</h2>{data.questions.length ? <ol className="border-b border-line">{data.questions.map((item) => <Question key={item.id} item={item} onVote={data.open && !busy ? (on) => void act(`${path}/questions/${item.id}/vote`, { on }) : undefined} />)}</ol> : <p className="text-lg text-muted">{t(data.open && data.questionsOpen ? 'none' : 'noneShort')}</p>}</section>
    </div>
  );
}
