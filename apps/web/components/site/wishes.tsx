'use client';

import { wishSchema, type WishView } from '@sehne/shared';
import { Bell, Check, ThumbsUp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { focusFirstError } from '@/lib/use-draft';
import { useDates } from '@/lib/use-dates';
import { useProblem } from '@/lib/use-problem';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';

function Add({ onSent }: { onSent: () => Promise<void> }) {
  const t = useTranslations('wish');
  const explain = useProblem();
  const lang = useLocale();
  const [value, setValue] = useState({ name: '', email: '' });
  const [wrong, setWrong] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<'added' | 'addedWaiting' | null>(null);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = wishSchema.safeParse({ ...value, lang });
    if (!parsed.success) {
      setWrong(parsed.error.issues.map((issue) => String(issue.path[0])));
      return focusFirstError();
    }
    setBusy(true);
    setFailure(null);
    setSent(null);
    try {
      const { status } = await api<{ status: 'WAITING' | 'SHOWN' }>('/wishes', { method: 'POST', body: parsed.data });
      setSent(status === 'SHOWN' ? 'added' : 'addedWaiting');
      setValue({ ...value, name: '' });
      await onSent();
    } catch (error) {
      setFailure(explain(error));
    }
    setBusy(false);
  };
  const set = (changes: Partial<typeof value>) => { setValue({ ...value, ...changes }); setWrong([]); setSent(null); };
  return (
    <form noValidate onSubmit={(event) => void send(event)} className="grid content-start gap-5">
      <h2 className="text-3xl">{t('addTitle')}</h2>
      <Field label={t('name')} maxLength={80} autoComplete="off" value={value.name} error={wrong.includes('name') ? t('nameError') : undefined} onChange={(event) => set({ name: event.target.value })} />
      <Field label={t('email')} type="email" autoComplete="email" hint={t('emailHint')} value={value.email} error={wrong.includes('email') ? t('emailError') : undefined} onChange={(event) => set({ email: event.target.value })} />
      <div role="status">{sent && <Notice tone="good">{t(sent)}</Notice>}</div>
      {failure && <Notice tone="bad">{failure}</Notice>}
      <Button type="submit" loading={busy} className="justify-self-start">{t('add')}</Button>
    </form>
  );
}

function Remind({ wish }: { wish: WishView }) {
  const t = useTranslations('wish');
  const explain = useProblem();
  const lang = useLocale();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = wishSchema.shape.email.safeParse(email);
    if (!parsed.success || !parsed.data) {
      setError(t('emailError'));
      return focusFirstError();
    }
    setState('busy');
    try {
      await api(`/wishes/${wish.id}/vote`, { method: 'PUT', body: { email: parsed.data, lang } });
      setState('done');
    } catch (reason) {
      setError(explain(reason));
      setState('idle');
    }
  };
  if (state === 'done') return <p role="status" className="inline-flex items-center gap-2 font-medium text-good"><Check aria-hidden className="size-5" />{t('notifyDone')}</p>;
  if (!open) return <button type="button" aria-label={t('notify', { name: wish.name })} className="inline-flex min-h-11 items-center gap-2 underline underline-offset-4 hover:no-underline" onClick={() => setOpen(true)}><Bell aria-hidden className="size-4" />{t('notifyOpen')}</button>;
  return <form noValidate onSubmit={(event) => void save(event)} className="mt-2 flex max-w-xl flex-wrap items-end gap-3"><Field autoFocus className="min-w-56 flex-1" label={t('notify', { name: wish.name })} type="email" autoComplete="email" value={email} error={error} onChange={(event) => { setEmail(event.target.value); setError(undefined); }} /><Button type="submit" variant="secondary" loading={state === 'busy'}>{t('notifyOpen')}</Button></form>;
}

export function Wishes({ initial }: { initial: WishView[] }) {
  const t = useTranslations('wish');
  const locale = useLocale();
  const { day } = useDates();
  const explain = useProblem();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const load = useCallback(() => api<WishView[]>(`/wishes?lang=${locale}`).then(setItems, () => undefined), [locale]);
  // Server səhifəni hamı üçün eyni qurur: "səs vermisən" işarəsi brauzerdə gəlir.
  useEffect(() => { void load(); }, [load]);
  const vote = async (wish: WishView) => {
    setBusy(wish.id);
    setFailure(null);
    await api(`/wishes/${wish.id}/vote`, wish.voted ? { method: 'DELETE' } : { method: 'PUT', body: { email: '', lang: locale } }).catch((error: unknown) => setFailure(explain(error)));
    await load();
    setBusy(null);
  };
  return (
    <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_22rem]">
      <section>
        <h2 className="mb-5 text-3xl">{t('list')}</h2>
        {failure && <Notice tone="bad" className="mb-4">{failure}</Notice>}
        {!items.length ? <p className="text-lg text-muted">{t('empty')}</p> : (
          <ol className="border-b border-line">
            {items.map((wish) => (
              <li key={wish.id} className="grid grid-cols-[1fr_auto] items-start gap-x-6 gap-y-1 border-t border-line py-4">
                <div className="min-w-0">
                  <h3 className="text-2xl break-words sm:text-3xl">{wish.name}</h3>
                  {wish.event ? <Link href={`/tedbirler/${wish.event.slug}`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4 hover:no-underline">{t('coming', { title: wish.event.title, date: day(wish.event.startsAt) })}</Link> : wish.voted && <Remind wish={wish} />}
                </div>
                <div className="grid justify-items-end gap-1"><Button variant={wish.voted ? 'primary' : 'secondary'} aria-pressed={wish.voted} aria-label={t(wish.voted ? 'unvoteNamed' : 'voteNamed', { name: wish.name })} loading={busy === wish.id} disabled={busy !== null} className="px-4" onClick={() => void vote(wish)}>{busy !== wish.id && (wish.voted ? <Check aria-hidden className="size-5" /> : <ThumbsUp aria-hidden className="size-5" />)}{t(wish.voted ? 'voted' : 'vote')}</Button><p className="nums text-muted">{t('votes', { count: wish.votes })}</p></div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <Add onSent={load} />
    </div>
  );
}
