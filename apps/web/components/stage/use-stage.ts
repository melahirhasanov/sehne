'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

export function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(QUERY);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia(QUERY).matches,
    () => true,
  );
}

/** Prosessorla çəkilən 3D: açılır, amma saniyədə bir neçə kadr verir və telefonu qızdırır. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/** Prosessorun içindəki videokart: hər pikselin qiyməti var. */
const SHARED = /intel(?!.*arc)|mali|adreno|powervr/i;
let shared = false;
/** Səhnənin başlanğıc piksel sayı limiti. Güclü videokartda ekranın öz sıxlığı saxlanır. */
export const pixelBudget = () => (shared ? 1_500_000 : 4_500_000);

/** Ekranın saniyədə neçə kadr göstərdiyi. 48 Hz ekranda 48 kadr itki deyil, 60 Hz ekranda itkidir. */
export function screenRate(): Promise<number> {
  return new Promise((resolve) => {
    const gaps: number[] = [];
    let last = 0;
    const step = (now: number) => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < 24) return requestAnimationFrame(step);
      gaps.sort((a, b) => a - b);
      resolve(1000 / gaps[8]!);
    };
    requestAnimationFrame(step);
  });
}

let supported: boolean | undefined;
function supports3D() {
  if (supported !== undefined) return supported;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency ?? 8) <= 2) return (supported = false);
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return (supported = false);
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  shared = SHARED.test(renderer);
  return (supported = !SOFTWARE.test(renderer));
}
const never = () => () => {};

/** Zəif cihazda, WebGL olmayanda və ya hərəkət azaldılanda 3D yüklənmir, şəkil qalır. null: hələ bilinmir (server). */
export function useCanRender3D(): boolean | null {
  const reduced = useReducedMotion();
  const capable = useSyncExternalStore<boolean | null>(never, supports3D, () => null);
  return capable === null ? null : capable && !reduced;
}
