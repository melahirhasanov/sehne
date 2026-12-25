'use client';

import { Canvas, type CanvasProps, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SceneControls } from './stage';
import { pixelBudget, screenRate } from './use-stage';

function Lifecycle({ active, onReady, onLost }: SceneControls) {
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const frames = useRef(0);
  useEffect(() => {
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, [canvas, onLost]);
  useEffect(() => { if (active) invalidate(); }, [active, invalidate]);
  useFrame(() => {
    if (frames.current > 3) return;
    if (++frames.current === 3) onReady();
    invalidate();
  });
  return null;
}

/** Kadr sürəti düşəndə piksel sıxlığı pillə-pillə azalır, hərəkət axıcı qalır. */
function Quality({ onSlow }: { onSlow: () => void }) {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    void screenRate().then((value) => { if (!gone) setRate(value); });
    return () => { gone = true; };
  }, []);
  if (!rate) return null;
  return <PerformanceMonitor ms={200} iterations={5} bounds={() => [Math.min(60, rate) * 0.9, 1000]} onDecline={onSlow} />;
}

type Props = SceneControls & CanvasProps & { /** Daim hərəkət etmir: kadr yalnız dəyişiklik olanda çəkilir. */ still?: boolean };

/** Bütün səhnələrin ortaq canvas-ı: piksel sıxlığı limiti və render dayandırılması. */
export function StageCanvas({ active, onReady, onLost, still = false, children, ...props }: Props) {
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);
  const [limit] = useState(() => {
    const narrow = window.matchMedia('(max-width: 767px)').matches;
    // Dayanan səhnə bir neçə kadr çəkir, ona görə kəskinliyi azaltmağa ehtiyac yoxdur.
    const budget = still ? Infinity : Math.sqrt(pixelBudget() / (window.innerWidth * window.innerHeight));
    return Math.max(0.8, Math.min(window.devicePixelRatio, narrow ? 1.5 : 2, budget));
  });
  const shown = useCallback(() => {
    setReady(true);
    onReady();
  }, [onReady]);
  return (
    <Canvas dpr={limit * scale} frameloop={!active ? 'never' : still ? 'demand' : 'always'} {...props}>
      {!still && ready && active && <Quality onSlow={() => setScale((value) => Math.max(0.6, value - 0.1))} />}
      <Lifecycle active={active} onReady={shown} onLost={onLost} />
      {children}
    </Canvas>
  );
}
