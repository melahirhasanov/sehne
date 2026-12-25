'use client';

import { ArrowDown, ArrowLeft, ArrowUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="mb-4 inline-flex min-h-11 items-center gap-2 font-medium hover:underline"><ArrowLeft aria-hidden className="size-5" />{children}</Link>;
}

const icon = 'inline-grid size-11 place-items-center hover:bg-surface disabled:text-line';
export function RowTools({ name, index, count, onMove, onRemove }: { name: string; index: number; count: number; onMove?: (to: number) => void; onRemove?: () => void }) {
  const t = useTranslations('formParts');
  return (
    <div className="flex shrink-0">
      {onMove && <button type="button" className={icon} aria-label={t('up', { name })} disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp aria-hidden className="size-5" /></button>}
      {onMove && <button type="button" className={icon} aria-label={t('down', { name })} disabled={index === count - 1} onClick={() => onMove(index + 1)}><ArrowDown aria-hidden className="size-5" /></button>}
      {onRemove && <button type="button" className={icon} aria-label={t('remove', { name })} onClick={onRemove}><Trash2 aria-hidden className="size-5" /></button>}
    </div>
  );
}

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Təkrarlanan sətirlər: proqram, suallar, zallar, linklər. */
export function Rows<T>({ items, onChange, empty, add, create, name, children, movable }: { items: T[]; onChange: (items: T[]) => void; empty: string; add: string; create: () => T; name: (item: T, index: number) => string; children: (item: T, set: (changes: Partial<T>) => void, index: number) => ReactNode; movable?: boolean }) {
  return (
    <div className="grid justify-items-start gap-4">
      {items.length ? (
        <ol className="w-full border-t border-line">
          {items.map((item, index) => (
            <li key={index} className="flex flex-col-reverse gap-x-4 border-b border-line py-4 sm:flex-row sm:items-start">
              <div className="grid min-w-0 flex-1 gap-4">{children(item, (changes) => onChange(items.map((other, position) => (position === index ? { ...other, ...changes } : other))), index)}</div>
              <RowTools name={name(item, index)} index={index} count={items.length} onMove={movable ? (to) => onChange(move(items, index, to)) : undefined} onRemove={() => onChange(items.filter((_, position) => position !== index))} />
            </li>
          ))}
        </ol>
      ) : <p className="text-muted">{empty}</p>}
      <Button variant="secondary" onClick={() => onChange([...items, create()])}>{add}</Button>
    </div>
  );
}

/** Uzun formada "Yadda saxla" həmişə əl altındadır. */
export function SaveBar({ dirty, busy, failure, done, onSave }: { dirty: boolean; busy: boolean; failure: string | null; done: string | null; onSave: () => void }) {
  const t = useTranslations('formParts');
  return (
    <div className="save-bar sticky bottom-0 z-20 -mx-5 flex flex-wrap items-center gap-4 border-t border-line bg-bg px-5 py-3 sm:-mx-10 sm:px-10">
      <Button loading={busy} disabled={!dirty} onClick={onSave}>{t('save')}</Button>
      {failure ? <Notice tone="bad" className="py-2">{failure}</Notice> : dirty ? <p className="text-muted">{t('dirty')}</p> : done && <Notice tone="good" className="py-2">{done}</Notice>}
    </div>
  );
}
