'use client';

import type { UserImportResult } from '@sehne/shared';
import { LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, download } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';

const MAX_BYTES = 2 * 1024 * 1024;
export function UserImport({ onDone }: { onDone: () => Promise<unknown> }) {
  const t = useTranslations('userImport');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UserImportResult | null>(null);
  const send = async (file: File) => {
    setError(null);
    setResult(null);
    if (file.size > MAX_BYTES) return setError(t('big'));
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const next = await api<UserImportResult>('/admin/users/import', { method: 'POST', body });
      setResult(next);
      if (next.added) await onDone();
    } catch (reason) {
      setError(messageOf(reason));
    }
    setBusy(false);
  };
  return (
    <div className="mb-8 grid justify-items-start gap-4 border border-line p-5 sm:p-8">
      <h2 className="text-2xl">{t('title')}</h2>
      <p className="max-w-[65ch]">{t('text')}</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => void download('/admin/users/template.xlsx', 'istifadeciler.xlsx').catch((reason: unknown) => setError(messageOf(reason)))}>{t('template')}</Button>
        <label className="inline-flex min-h-12 items-center gap-2 bg-accent px-6 font-semibold text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">{busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}{t('choose')}<input type="file" className="sr-only" accept=".xlsx" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void send(file); }} /></label>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {result && (result.errors.length ? <><Notice tone="bad">{t('failed')}</Notice><ul className="grid gap-1">{result.errors.map((item, index) => <li key={index}><b className="nums">{t('row', { number: item.row })}</b> {item.message}</li>)}</ul></> : <Notice tone="good">{t('done', { count: result.added, linked: result.linked })}</Notice>)}
    </div>
  );
}
