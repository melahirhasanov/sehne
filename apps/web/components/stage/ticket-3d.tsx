'use client';

import { RotateCw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { type PointerEvent, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { themeStyle } from '@/lib/theme';
import { Button } from '../ui/button';
import { Stage } from './stage';
import type { TicketFace, Turn } from './ticket-scene';
import { useCanRender3D } from './use-stage';

const TicketScene = dynamic(() => import('./ticket-scene'), { ssr: false });
const REST = { yaw: -0.2, pitch: 0.06 };

/** 3D-dən əvvəl və 3D açılmayanda görünən düz bilet. */
function FlatTicket({ title, day, holder, type, qr }: TicketFace) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-surface p-[4%]">
      <div style={themeStyle('light')} className="grid aspect-[23/10] w-full max-w-xl grid-cols-[1fr_33%] border-l-8 border-accent bg-bg text-ink">
        <div className="flex min-w-0 flex-col justify-between p-[6%]">
          <p className="display line-clamp-2 text-2xl text-accent sm:text-4xl">{title}</p>
          <div className="text-xs sm:text-base"><p className="truncate font-semibold">{day}</p><p className="truncate font-bold">{holder}</p><p className="truncate text-muted">{type}</p></div>
        </div>
        <div className="grid place-items-center border-l-2 border-dashed border-line p-[8%]">
          {/* eslint-disable-next-line @next/next/no-img-element -- hazır SVG, emal lazım deyil */}
          {qr && <img src={qr} alt="" className="aspect-square w-full bg-white" />}
        </div>
      </div>
    </div>
  );
}

/** Ad və QR olan bilet: siçan, barmaq və ya düymə ilə çevrilir. Girişdə göstərilən düz QR ayrıcadır. */
export function Ticket3D(face: Omit<TicketFace, 'brand'>) {
  const t = useTranslations();
  const can3D = useCanRender3D();
  const turn = useRef<Turn>({ ...REST, wake: () => {} });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const item = { ...face, brand: t('nav.brand') };
  const live = can3D === true && !failed;
  const move = (event: PointerEvent) => {
    if (drag.current?.id !== event.pointerId) return;
    turn.current.yaw += (event.clientX - drag.current.x) * 0.011;
    turn.current.pitch = Math.min(0.6, Math.max(-0.6, turn.current.pitch + (event.clientY - drag.current.y) * 0.006));
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    turn.current.wake();
  };
  const stop = () => { drag.current = null; };
  const flip = () => {
    const half = Math.round((turn.current.yaw - REST.yaw) / Math.PI) + 1;
    Object.assign(turn.current, { yaw: half * Math.PI + REST.yaw, pitch: REST.pitch });
    turn.current.wake();
  };
  return (
    <div className="w-full print:hidden">
      {/* Şaquli sürüşdürmə səhifənindir, üfüqi hərəkət bileti çevirir. */}
      <div
        className={cn('relative aspect-[2/1] w-full select-none', live && 'cursor-grab touch-pan-y active:cursor-grabbing')}
        onPointerDown={(event) => { drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <Stage className="absolute inset-0" fallback={<FlatTicket {...item} />}>
          {(controls) => <TicketScene {...controls} onLost={() => { controls.onLost(); setFailed(true); }} face={item} turn={turn} />}
        </Stage>
      </div>
      {live && <Button variant="secondary" className="mt-3" onClick={flip}><RotateCw aria-hidden className="size-5" />{t('tickets.ticket.flip')}</Button>}
    </div>
  );
}
