import { z } from 'zod';

export const LOCALES = ['az', 'ru', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'az';
export const TIME_ZONE = 'Asia/Baku';

/** Üç dildə mətn. Azərbaycanca əsasdır, boş dil üçün o göstərilir. */
export type Localized = Record<Locale, string>;
export const EMPTY_TEXT: Localized = { az: '', ru: '', en: '' };
export const pick = (text: Localized, locale: Locale): string => text[locale] || text.az;

const part = (max: number) => z.string().trim().max(max, `Mətn ${max} simvoldan qısa olmalıdır`);
export const localized = (max: number) => z.object({ az: part(max), ru: part(max).default(''), en: part(max).default('') });
export const localizedRequired = (max: number, message: string) => z.object({ az: part(max).min(1, message), ru: part(max).default(''), en: part(max).default('') });

const LETTERS: Record<string, string> = { ə: 'e', ı: 'i' };
/** Axtarış üçün: "Şəhər", "seher" və "SEHER" eyni olur. */
export const fold = (text: string): string =>
  text
    .replace(/[İI]/g, 'i')
    .toLowerCase()
    .replace(/[əı]/g, (letter) => LETTERS[letter]!)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Ünvan üçün qısa ad: "Bir axşam, iki kreslo" -> "bir-axsam-iki-kreslo". */
export const slugify = (text: string): string =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');
