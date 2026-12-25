import { expect, it } from 'vitest';
import { SITE_MESSAGES } from '@/i18n/messages';

const flat = (data: object, prefix = ''): [string, string][] => Object.entries(data).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value] as [string, string]] : flat(value as object, `${prefix}${key}.`)));
const args = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]!).filter((name) => !/^\d/.test(name));

it('üç dildə eyni açarlar və eyni dəyişənlər var, boş tərcümə yoxdur', () => {
  const az = new Map(flat(SITE_MESSAGES.az));
  for (const messages of [SITE_MESSAGES.ru, SITE_MESSAGES.en]) {
    const other = new Map(flat(messages));
    expect([...other.keys()].sort()).toEqual([...az.keys()].sort());
    for (const [key, text] of other) {
      expect(text, key).not.toBe('');
      for (const name of new Set(args(az.get(key)!))) expect(args(text), key).toContain(name);
    }
  }
});
