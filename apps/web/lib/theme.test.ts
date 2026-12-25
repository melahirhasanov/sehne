import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { MODES, TOKENS } from './theme';

describe.each(MODES)('%s rejim', (mode) => {
  const t = TOKENS[mode];
  it.each(['ink', 'muted', 'good', 'warn', 'bad'] as const)('%s mətni oxunur', (role) => {
    expect(contrast(t[role], t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t[role], t.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it('əsas düymə və sahə çərçivəsi görünür', () => {
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.accent, t.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.line, t.surface)).toBeGreaterThanOrEqual(3);
    for (const series of [t.series1, t.series2]) expect(contrast(series, t.bg)).toBeGreaterThanOrEqual(3);
  });
});
