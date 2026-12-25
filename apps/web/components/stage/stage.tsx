'use client';

import { getImageProps, type StaticImageData } from 'next/image';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useCanRender3D } from './use-stage';

export type SceneControls = { active: boolean; onReady: () => void; onLost: () => void };

type PosterProps = { wide: StaticImageData; narrow?: StaticImageData; sizes?: string; eager?: boolean; className?: string };
/** 3D səhnədən çəkilmiş şəkil. Telefonda dik kadr seçilir. */
export function Poster({ wide, narrow, sizes = '100vw', eager, className }: PosterProps) {
  const image = { alt: '', sizes, loading: eager ? 'eager' : 'lazy', fetchPriority: eager ? 'high' : 'auto' } as const;
  const desktop = getImageProps({ ...image, src: wide }).props;
  return (
    <picture>
      {narrow && <source media="(max-width: 639px)" srcSet={getImageProps({ ...image, src: narrow }).props.srcSet} sizes={sizes} />}
      <img {...desktop} alt="" className={cn('absolute inset-0 size-full object-cover', className)} />
    </picture>
  );
}

type Props = { className?: string; fallback: ReactNode; /** 3D heç açılmayacaqsa göstərilən son vəziyyət. */ still?: ReactNode; /** Birinci ekrandadırsa, 3D dərhal yüklənir. */ first?: boolean; children: (controls: SceneControls) => ReactNode };

/** Əvvəl statik variant, sonra 3D. Səhnə yaxınlaşanda yüklənir, ekrandan çıxanda render dayanır. */
export function Stage({ className, fallback, still, first = false, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const can3D = useCanRender3D();
  const [near, setNear] = useState(first);
  const [active, setActive] = useState(first);
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const show = can3D === true && near && !lost;

  useEffect(() => {
    if (!box.current) return;
    const visible = new IntersectionObserver(([entry]) => setActive(entry?.isIntersecting ?? false));
    const close = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) setNear(true); }, { rootMargin: '400px' });
    visible.observe(box.current);
    close.observe(box.current);
    return () => {
      visible.disconnect();
      close.disconnect();
    };
  }, []);

  return (
    <div ref={box} aria-hidden className={cn('stage relative overflow-hidden', className)} data-ready={show && ready}>
      <div className="stage-poster absolute inset-0">{fallback}{(can3D === false || lost) && still}</div>
      {show && <div className="stage-canvas absolute inset-0">{children({ active, onReady: () => setReady(true), onLost: () => setLost(true) })}</div>}
    </div>
  );
}
