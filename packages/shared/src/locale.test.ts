import { describe, expect, it } from 'vitest';
import { eventInputSchema, publishProblems } from './events.js';
import { EMPTY_TEXT, fold, pick, slugify } from './locale.js';

describe('dil', () => {
  it('axtarışda hərf işarələri və böyük hərf fərq etmir', () => {
    for (const text of ['Şəhər işığı', 'SEHER ISIGI', 'şeher  İşıgı']) expect(fold(text)).toBe('seher isigi');
    expect(fold('Ёлка и Йод')).toBe('елка и иод');
  });
  it('ünvan yalnız latın hərflərindən ibarətdir', () => {
    expect(slugify('Bir axşam, iki kreslo!')).toBe('bir-axsam-iki-kreslo');
    expect(slugify('Ğəzəl çayı: üç öyrədici')).toBe('gezel-cayi-uc-oyredici');
    expect(slugify('Ночь')).toBe('');
  });
  it('tərcümə yoxdursa azərbaycanca göstərilir', () => {
    expect(pick({ az: 'Söhbət', ru: 'Беседа', en: '' }, 'ru')).toBe('Беседа');
    expect(pick({ az: 'Söhbət', ru: 'Беседа', en: '' }, 'en')).toBe('Söhbət');
  });
});

describe('tədbir qaydaları', () => {
  const base = { title: { az: 'Ad' }, summary: { az: '' }, description: { az: '' }, refund: { az: '' }, typeId: '0190a000-0000-7000-8000-000000000001', format: 'LIVE', startsAt: '2027-02-06T19:00:00+04:00', endsAt: '2027-02-06T18:00:00+04:00', guestIds: [], sessions: [], faq: [], sponsors: [] };
  it('bitmə başlamadan əvvəl ola bilməz', () => {
    expect(eventInputSchema.safeParse(base).error?.issues[0]?.path).toEqual(['endsAt']);
  });
  it('sponsor linkində javascript: qəbul olunmur', () => {
    expect(eventInputSchema.safeParse({ ...base, endsAt: null, sponsors: [{ name: 'A', url: 'javascript:alert(1)' }] }).success).toBe(false);
  });
  it('onlayn tədbirə məkan lazım deyil, canlıya lazımdır', () => {
    const event = { summary: { ...EMPTY_TEXT, az: 'a' }, description: { ...EMPTY_TEXT, az: 'b' }, startsAt: 'x', endsAt: 'y', venueId: null };
    expect(publishProblems({ ...event, format: 'ONLINE' })).toEqual({});
    expect(Object.keys(publishProblems({ ...event, format: 'HYBRID' }))).toEqual(['venueId']);
  });
});
