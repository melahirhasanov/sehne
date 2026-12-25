import { useSyncExternalStore } from 'react';
import type { Mode } from './theme';

const KEY = 'sehne-mode';
const listeners = new Set<() => void>();
let memory: Mode | null = null;

function read(): Mode {
  if (memory) return memory;
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}
function set(mode: Mode) {
  memory = mode;
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // Yaddaş bağlıdırsa, seçim bu səhifə üçün qalır.
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Kurs və admin üçün rejim: susmaya görə açıq, seçim brauzerdə qalır. */
export const useMode = () => [useSyncExternalStore(subscribe, read, (): Mode => 'light'), set] as const;
