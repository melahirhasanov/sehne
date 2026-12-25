import { describe, expect, it } from 'vitest';
import { destination } from './session';

describe('girişdən sonrakı ünvan', () => {
  it('rolun öz bölməsinə aparır', () => {
    expect(destination(['student'])).toBe('/sagird');
    expect(destination(['admin', 'teacher'])).toBe('/admin');
  });
  it('yalnız icazəli bölməyə qayıdır', () => {
    expect(destination(['admin'], '/admin/jurnal?page=2')).toBe('/admin/jurnal?page=2');
    expect(destination(['student'], '/admin')).toBe('/sagird');
    expect(destination(['student'], '//pis.example')).toBe('/sagird');
    expect(destination(['student'], 'https://pis.example')).toBe('/sagird');
    expect(destination(['student'], '/sagirdler')).toBe('/sagird');
  });
});
