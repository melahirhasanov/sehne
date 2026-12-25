import { describe, expect, it } from 'vitest';
import { filterHref, monthGrid, readFilters, shiftMonth } from './event-filters';
import { toBlocks } from './prose';

describe('filtr ünvanı', () => {
  it('yanlış dəyərləri atır', () => {
    expect(readFilters({ q: ['  söz ', 'b'], type: '../x', format: 'YOX', from: '2027-02-31', page: '-2', month: '2027-13', view: 'z' }, '2027-01-05')).toEqual({ q: 'söz', type: '', format: '', from: '', to: '', view: 'upcoming', month: '2027-01', page: 1 });
  });
  it('filtr dəyişəndə birinci səhifəyə qayıdır, ünvan oxunub eyni qalır', () => {
    const filters = readFilters({ q: 'şəhər', type: 'seminar', page: '3' }, '2027-01-05');
    const href = filterHref(filters, { format: 'ONLINE' });
    expect(href).not.toContain('page');
    expect(readFilters(Object.fromEntries(new URL(href, 'http://a').searchParams), '2027-01-05')).toEqual({ ...filters, format: 'ONLINE', page: 1 });
  });
});

describe('təqvim', () => {
  it('həftə bazar ertəsindən başlayır, fevral düz bitir', () => {
    expect(monthGrid('2027-02')).toHaveLength(4);
    expect(monthGrid('2027-02')[0]![0]).toBe('2027-02-01');
    expect(monthGrid('2027-01')[0]).toEqual([null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03']);
    expect([shiftMonth('2026-12', 1), shiftMonth('2027-01', -1)]).toEqual(['2027-01', '2026-12']);
  });
});

it('mətni abzas və siyahıya bölür', () => {
  expect(toBlocks('Bir\niki\n\nGirişi:\n- a\n- b\nson')).toEqual([{ type: 'text', lines: ['Bir', 'iki'] }, { type: 'text', lines: ['Girişi:'] }, { type: 'list', lines: ['a', 'b'] }, { type: 'text', lines: ['son'] }]);
});
