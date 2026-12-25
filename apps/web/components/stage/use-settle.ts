'use client';

import { type RootState, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { MathUtils } from 'three';
import type { Progress } from './progress';

/** Dayanan səhnə üçün: dəyər hədəfə yumşaq çatır, çatandan sonra kadr çəkilmir. */
export function useSettle(progress: Progress, apply: (value: number, state: RootState) => void, speed = 5) {
  const invalidate = useThree((state) => state.invalidate);
  const value = useRef(-1);
  useEffect(() => progress.listen(() => invalidate()), [progress, invalidate]);
  useFrame((state, delta) => {
    const goal = progress.current;
    if (value.current < 0) value.current = goal;
    // Uzun fasilədən sonra ilk kadrın vaxtı böyükdür, obyekt tullanmasın.
    value.current = MathUtils.damp(value.current, goal, speed, Math.min(delta, 0.05));
    if (Math.abs(value.current - goal) < 0.0008) value.current = goal;
    else invalidate();
    apply(value.current, state);
  });
}
