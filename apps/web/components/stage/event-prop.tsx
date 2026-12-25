'use client';

import dynamic from 'next/dynamic';
import { useRef } from 'react';
import { cn } from '@/lib/cn';
import { propKind } from '@/lib/stage-kind';
import { PROPS } from './posters';
import { useRevealProgress } from './progress';
import { Poster, Stage } from './stage';

const PropScene = dynamic(() => import('./prop-scene'), { ssr: false });

/** Tədbirin tipinə uyğun obyekt: kitab, mikrofon və ya səhnə işıqları. Sürüşdürdükcə açılır. */
export function EventProp({ type, className, eager }: { type: string; className?: string; eager?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const progress = useRevealProgress(box);
  const kind = propKind(type);
  const { start, open } = PROPS[kind];
  const sizes = '(min-width: 1024px) 65vw, 100vw';
  return (
    <div ref={box} className={cn('relative', className)}>
      <Stage className="absolute inset-0" fallback={<Poster wide={start} sizes={sizes} eager={eager} />} still={<Poster wide={open} sizes={sizes} />}>
        {(controls) => <PropScene {...controls} kind={kind} progress={progress} />}
      </Stage>
    </div>
  );
}
