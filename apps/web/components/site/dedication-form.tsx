'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

export function DedicationForm({ code, initial }: { code: string; initial: string }) {
  const t = useTranslations('signing');
  const explain = useTicketErrors();
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/tickets/${code}/dedication`, { method: 'PUT', body: { text } });
      setSaved(text);
      setDone(true);
    } catch (reason) {
      setError(explain(reason));
    }
    setBusy(false);
  };
  return (
    <form onSubmit={(event) => void save(event)} className="grid gap-3">
      <Field label={t('dedication')} hint={t('dedicationHint')} maxLength={60} autoComplete="off" value={text} error={error} onChange={(event) => { setText(event.target.value); setDone(false); }} />
      <div className="flex min-h-12 flex-wrap items-center gap-4">
        {text !== saved && <Button type="submit" variant="secondary" loading={busy}>{t('dedicationSave')}</Button>}
        <p role="status" className="font-medium text-good empty:hidden">{done && t('dedicationSaved')}</p>
      </div>
    </form>
  );
}
