'use client';

import { type FinanceReport, formatAzn } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { ticks } from '@/lib/ticks';
import { useMonth } from '../cabinet/invoices';
import { Table } from '../ui/table';

const HEIGHT = 260;
const PAD = { top: 16, right: 8, bottom: 30, left: 64 };
const SERIES = [['tickets', 'var(--series1)'], ['courses', 'var(--series2)']] as const;

/** 12 ayın gəliri: bilet və kurs üst-üstə. Qaytarılan pul ayrıca oxunur, ona görə yalnız izahda və cədvəldədir. */
export function MoneyChart({ months }: { months: FinanceReport['months'] }) {
  const t = useTranslations('adminFinance');
  const month = useMonth();
  const short = useTranslations('monthShort');
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const end = months.length - 1;
  const lines = ticks(Math.max(...months.map((row) => row.tickets + row.courses)));
  const top = lines.at(-1)!;
  const slot = (width - PAD.left - PAD.right) / months.length;
  const bar = Math.min(28, slot * 0.6);
  const y = (value: number) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);
  const center = (index: number) => PAD.left + slot * (index + 0.5);
  const words = (row: FinanceReport['months'][number]) => t('chartPoint', { month: month(row.month), tickets: formatAzn(row.tickets), courses: formatAzn(row.courses), refunds: formatAzn(row.refunds) });
  const point = active === null ? null : months[active]!;
  // Dar ekranda ay adları üst-üstə düşməsin: sonuncu ay həmişə görünür.
  const every = Math.ceil(38 / Math.max(slot, 1));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">{SERIES.map(([key, color]) => <li key={key} className="flex items-center gap-2"><span aria-hidden className="size-3.5" style={{ background: color }} />{t(key)}</li>)}</ul>
      <div ref={box} className="relative" style={{ minHeight: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width} height={HEIGHT} role="slider" tabIndex={0} aria-label={t('chart')} aria-valuemin={1} aria-valuemax={months.length} aria-valuenow={(active ?? end) + 1} aria-valuetext={words(months[active ?? end]!)} className="block touch-pan-y"
            onPointerMove={(event) => { const at = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - PAD.left) / slot); setActive(at >= 0 && at <= end ? at : null); }}
            onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onFocus={() => setActive((value) => value ?? end)}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity }[event.key];
              if (step === undefined) return;
              event.preventDefault();
              setActive(Math.min(end, Math.max(0, (active ?? end) + step)));
            }}
          >
            {lines.map((value) => <g key={value}><line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="var(--line)" strokeOpacity={value ? 0.4 : 1} /><text x={PAD.left - 10} y={y(value)} dy="0.35em" textAnchor="end" fontSize="14" fill="var(--muted)">{formatAzn(value)}</text></g>)}
            {active !== null && <rect x={PAD.left + slot * active} y={PAD.top} width={slot} height={HEIGHT - PAD.top - PAD.bottom} fill="var(--line)" fillOpacity="0.18" />}
            {months.map((row, index) => {
              const x = center(index) - bar / 2;
              // İki rəngin arasında 2 piksel fon qalır.
              const gap = row.tickets && row.courses ? 2 : 0;
              return <g key={row.month}>{row.tickets > 0 && <rect x={x} width={bar} y={y(row.tickets)} height={y(0) - y(row.tickets)} fill={SERIES[0][1]} />}{row.courses > 0 && <rect x={x} width={bar} y={y(row.tickets + row.courses)} height={Math.max(1, y(row.tickets) - y(row.tickets + row.courses) - gap)} fill={SERIES[1][1]} />}{(end - index) % every === 0 && <text x={center(index)} y={HEIGHT - 8} textAnchor="middle" fontSize="14" fill="var(--muted)">{short(String(Number(row.month.slice(5))) as '1')}</text>}</g>;
            })}
          </svg>
        )}
        {point && (
          <div aria-hidden className="nums pointer-events-none absolute top-0 border border-line bg-bg px-3 py-2 whitespace-nowrap" style={center(active!) > width / 2 ? { right: width - center(active!) + slot / 2 + 8 } : { left: center(active!) + slot / 2 + 8 }}>
            <p className="font-semibold">{month(point.month)}</p>
            {SERIES.map(([key, color]) => <p key={key} className="flex items-center gap-2"><span className="size-3" style={{ background: color }} />{t(key)}: {formatAzn(point[key])}</p>)}
            <p>{t('refunds')}: {formatAzn(point.refunds)}</p>
          </div>
        )}
      </div>
      <details>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center underline">{t('chartTable')}</summary>
        <Table label={t('chart')} head={[t('month'), t('tickets'), t('courses'), t('refunds'), t('net')]}>{months.toReversed().map((row) => <tr key={row.month} className="nums border-b border-line"><th scope="row" className="py-2 pr-4 font-normal">{month(row.month)}</th><td className="pr-4">{formatAzn(row.tickets)}</td><td className="pr-4">{formatAzn(row.courses)}</td><td className="pr-4">{formatAzn(row.refunds)}</td><td className="font-semibold">{formatAzn(row.tickets + row.courses - row.refunds)}</td></tr>)}</Table>
      </details>
    </div>
  );
}
