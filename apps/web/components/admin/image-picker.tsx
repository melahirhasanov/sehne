'use client';

import { EMPTY_TEXT, IMAGE_MAX_BYTES, type Locale, type MediaRow } from '@sehne/shared';
import { LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { Button } from '../ui/button';
import { LocalizedField } from '../ui/localized-field';
import { Notice } from '../ui/notice';
import { Picture } from '../ui/picture';

export function ImagePicker({ label, hint, value, onChange, lang }: { label: string; hint: string; value: MediaRow | null; onChange: (media: MediaRow | null) => void; lang: Locale }) {
  const t = useTranslations('image');
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (file: File) => {
    setError(null);
    if (file.size > IMAGE_MAX_BYTES) return setError(t('tooBig'));
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      onChange({ ...(await api<MediaRow>('/admin/media', { method: 'POST', body })), alt: value?.alt ?? EMPTY_TEXT });
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4">
      {value && <Picture image={value} alt={value.alt.az} sizes="24rem" className="h-auto max-h-80 w-auto max-w-full border border-line sm:max-w-sm" />}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="inline-flex min-h-12 items-center gap-2 border border-current px-6 font-semibold hover:bg-surface has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
          {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}{busy ? t('uploading') : value ? t('replace') : label}
          <input id={id} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
        </label>
        {value && <Button variant="quiet" onClick={() => onChange(null)}>{t('remove')}</Button>}
      </div>
      <p className="text-sm text-muted">{hint}</p>
      {error && <Notice tone="bad">{error}</Notice>}
      {value && <LocalizedField label={t('alt')} hint={t('altHint')} name="alt" lang={lang} value={value.alt} onChange={(alt) => onChange({ ...value, alt })} errors={{}} />}
    </div>
  );
}

/** Şəkil təsviri şəklin öz qeydindədir, ona görə ayrıca saxlanır. */
export const saveAlt = async (now: MediaRow | null, before: MediaRow | null) => {
  if (now && JSON.stringify(now.alt) !== JSON.stringify(before?.id === now.id ? before.alt : EMPTY_TEXT)) await api(`/admin/media/${now.id}`, { method: 'PUT', body: { alt: now.alt } });
};
