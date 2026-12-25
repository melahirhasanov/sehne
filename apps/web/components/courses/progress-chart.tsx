'use client';

import { type GradeReport, type GradeScale, SCALE_MAX, showScore } from '@sehne/shared';
import { useEffect, useRef, useState } from 'react';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';

const HEIGHT = 220;
const PAD = { top: 16, right: 16, bottom: 32, left: 40 };

/** Bir sıra, bir ox: ortalamanın günlər üzrə dəyişməsi. Rəqəmlər altdakı cədvəldə də var. */
export function ProgressChart({ progress, scale }: { progress: GradeReport['progress']; scale: GradeScale }) {
  const { t, score } = useCourse();
  const { day } = useDates();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  if (progress.length < 2) return <p className="text-muted">{t('chartLater')}</p>;

  const times = progress.map((item) => Date.parse(item.day));
  const [first, last] = [times[0]!, times.at(-1)!];
  const x = (index: number) => PAD.left + ((times[index]! - first) / (last - first)) * (width - PAD.left - PAD.right);
  const y = (percent: number) => PAD.top + (1 - percent / 100) * (HEIGHT - PAD.top - PAD.bottom);
  const nearest = (position: number) => progress.reduce((best, _, index) => (Math.abs(x(index) - position) < Math.abs(x(best) - position) ? index : best), 0);
  const end = progress.length - 1;
  const point = active === null ? null : progress[active]!;
  const label = (index: number) => t('chartPoint', { day: day(progress[index]!.day), score: score(progress[index]!.average, scale) });

  return (
    <div className="grid gap-3">
      <div ref={box} className="relative">
        {width > 0 && (
          <svg
            width={width} height={HEIGHT} role="slider" tabIndex={0} aria-label={t('chart')} aria-valuemin={1} aria-valuemax={progress.length} aria-valuenow={(active ?? end) + 1} aria-valuetext={label(active ?? end)}
            className="block touch-pan-y"
            onPointerMove={(event) => setActive(nearest(event.clientX - event.currentTarget.getBoundingClientRect().left))}
            onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onFocus={() => setActive((value) => value ?? end)}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity }[event.key];
              if (step === undefined) return;
              event.preventDefault();
              setActive(Math.min(end, Math.max(0, (active ?? end) + step)));
            }}
          >
            {[0, 50, 100].map((value) => <g key={value}><line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="var(--line)" strokeOpacity={value ? 0.5 : 1} /><text x={PAD.left - 10} y={y(value)} dy="0.35em" textAnchor="end" fontSize="14" fill="var(--muted)">{value === 100 ? SCALE_MAX[scale] : showScore(value, scale)}</text></g>)}
            <text x={PAD.left} y={HEIGHT - 8} fontSize="14" fill="var(--muted)">{day(progress[0]!.day)}</text>
            <text x={width - PAD.right} y={HEIGHT - 8} fontSize="14" textAnchor="end" fill="var(--muted)">{day(progress[end]!.day)}</text>
            {active !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--ink)" />}
            <polyline points={progress.map((item, index) => `${x(index)},${y(item.average)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {[...new Set([end, active ?? end])].map((index) => <circle key={index} cx={x(index)} cy={y(progress[index]!.average)} r="5" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />)}
          </svg>
        )}
        {point && <p aria-hidden className="nums pointer-events-none absolute top-0 border border-line bg-bg px-3 py-2 whitespace-nowrap" style={x(active!) > width / 2 ? { right: width - x(active!) + 12 } : { left: x(active!) + 12 }}><span className="block text-lg font-semibold">{score(point.average, scale)}</span><span className="text-muted">{day(point.day)}</span></p>}
      </div>
      <details>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center underline">{t('chartTable')}</summary>
        <table className="w-full max-w-md text-left"><thead><tr className="border-b-2 border-line"><th scope="col" className="py-2">{t('date')}</th><th scope="col" className="py-2">{t('average')}</th></tr></thead><tbody>{progress.toReversed().map((item) => <tr key={item.day} className="border-b border-line"><td className="py-2">{day(item.day)}</td><td className="py-2">{score(item.average, scale)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
