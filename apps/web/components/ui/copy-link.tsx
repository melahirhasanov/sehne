'use client';

import { Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from './button';
import { Field } from './field';

export function CopyLink({ label, value }: { label: string; value: string }) {
  const t = useTranslations('common');
  const [state, setState] = useState<'copied' | 'copyFailed' | null>(null);
  return (
    <div className="grid max-w-xl gap-2">
      <div className="flex flex-wrap items-end gap-3"><Field className="min-w-48 flex-1" label={label} readOnly value={value} onFocus={(event) => event.target.select()} /><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(value).then(() => setState('copied'), () => setState('copyFailed'))}><Copy aria-hidden className="size-5" />{t('copy')}</Button></div>
      <p role="status" className="text-muted">{state && t(state)}</p>
    </div>
  );
}
