'use client';

import 'katex/dist/katex.min.css';
import { Fragment, useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { hasFormula, splitFormula } from '@/lib/formula';

type Render = (source: string) => string;
let loaded: Render | null = null;
/** trust bağlıdır: formulanın içindən link və ya HTML keçmir. Səhv formula olduğu kimi yazılır. */
export const loadFormula = async () => {
  if (loaded) return;
  const { default: katex } = await import('katex');
  loaded = (source) => katex.renderToString(source, { throwOnError: false, trust: false, strict: false, maxSize: 20, maxExpand: 200 });
};

/** Mətn və formula. KaTeX yalnız formula olan sualda yüklənir. */
export function Rich({ children, className }: { children: string; className?: string }) {
  const math = hasFormula(children);
  const [render, setRender] = useState<Render | null>(() => loaded);
  useEffect(() => {
    if (!math || render) return;
    let open = true;
    void loadFormula().then(() => { if (open) setRender(() => loaded); }, () => undefined);
    return () => { open = false; };
  }, [math, render]);
  return <span className={cn('break-words whitespace-pre-line', className)}>{!math ? children : splitFormula(children).map((part, index) => <Fragment key={index}>{index % 2 === 0 ? part : render ? <span dangerouslySetInnerHTML={{ __html: render(part) }} /> : part}</Fragment>)}</span>;
}
