'use client';

import { type Reaction, REACTIONS } from '@sehne/shared';
import { Smile } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ComponentProps, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { REACTION_ICONS } from './stage';

export function Control({ label, on, badge, children, className, ...props }: ComponentProps<'button'> & { label: string; on?: boolean; badge?: number }) {
  return (
    <button type="button" className={cn('relative inline-flex min-h-14 min-w-14 flex-col items-center justify-center gap-0.5 px-2 text-xs font-medium transition-transform duration-150 active:scale-[0.97] disabled:text-muted sm:min-w-18 sm:text-sm', on ? 'bg-accent text-on-accent' : 'hover:bg-surface', className)} {...props}>
      {children}<span>{label}</span>
      {badge ? <span className="nums absolute top-0.5 right-0.5 min-w-5 bg-ink px-1 text-center text-xs font-bold text-bg">{badge}</span> : null}
    </button>
  );
}

export function Reactions({ onPick }: { onPick: (kind: Reaction) => void }) {
  const t = useTranslations('room');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className="relative" onBlur={(event) => { if (!box.current?.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } }}>
      <Control label={t('react')} aria-expanded={open} onClick={() => setOpen(!open)}><Smile aria-hidden className="size-6" /></Control>
      {open && <div className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 border border-line bg-bg">{REACTIONS.map((kind) => { const Icon = REACTION_ICONS[kind]; return <button key={kind} type="button" aria-label={t(`reactions.${kind}`)} title={t(`reactions.${kind}`)} className="grid size-12 place-items-center hover:bg-surface" onClick={() => { setOpen(false); onPick(kind); }}><Icon aria-hidden className="size-6" /></button>; })}</div>}
    </div>
  );
}
