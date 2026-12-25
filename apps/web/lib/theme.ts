import type { CSSProperties } from 'react';

export const MODES = ['dark', 'light'] as const;
export type Mode = (typeof MODES)[number];

export type Tokens = {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  good: string;
  warn: string;
  bad: string;
  /** Qrafikin iki sırası. Rəng korluğuna görə yoxlanıb, mətn rəngi deyil. */
  series1: string;
  series2: string;
};

/** Rənglərin yeganə mənbəyi. Kontrast theme.test.ts-də yoxlanır, istifadə qaydası DESIGN.md-dədir. */
export const TOKENS: Record<Mode, Tokens> = {
  dark: { bg: '#2b0710', surface: '#3d0d19', ink: '#ffeae0', muted: '#e0a9a2', line: '#a85a62', accent: '#ffbd5c', onAccent: '#2b0710', good: '#8fdcae', warn: '#ffcf7d', bad: '#ffaba0', series1: '#c9821a', series2: '#4a90d9' },
  light: { bg: '#faf5ea', surface: '#fffdf8', ink: '#36070f', muted: '#70484a', line: '#a9626b', accent: '#981430', onAccent: '#fffdf8', good: '#0c5c38', warn: '#744600', bad: '#a4131f', series1: '#b3203f', series2: '#2a6fb0' },
};

export function themeStyle(mode: Mode): CSSProperties {
  const { onAccent, ...colors } = TOKENS[mode];
  const variables = Object.fromEntries(Object.entries(colors).map(([name, value]) => [`--${name}`, value]));
  return { ...variables, '--on-accent': onAccent, colorScheme: mode } as CSSProperties;
}

/** Skanerin cavabı uzaqdan, günəş altında oxunur: hər iki rejimdə eyni, dolu rəng. */
export const SIGNALS = {
  pass: { background: '#0b6339', color: '#ffffff' },
  used: { background: '#ffd23f', color: '#2b0710' },
  stop: { background: '#a4131f', color: '#ffffff' },
  wait: { background: '#fff3f1', color: '#36070f' },
} as const;
