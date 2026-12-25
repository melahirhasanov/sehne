import { fold, type ImageRef, type Locale, LOCALES, type Localized, type MediaRow, pick } from '@sehne/shared';
import type { MediaFile, Prisma } from '../generated/prisma/client.js';

/** Json sütunlarına yalnız Zod-dan keçmiş məlumat yazılır, ona görə oxuyanda tip bərpa olunur. */
export const read = <T>(value: Prisma.JsonValue) => value as T;
export const text = (value: Prisma.JsonValue, locale: Locale) => pick(value as Localized, locale);
export const az = (value: Prisma.JsonValue) => (value as Localized).az;

export const searchText = (...parts: Localized[]) => fold(parts.flatMap((part) => Object.values(part)).join(' '));
/** Hər söz tapılmalıdır, sırası fərq etmir. Prisma % və _ işarələrini qorumur, ona görə özümüz qoruyuruq. */
export const words = (query: string) => fold(query).split(' ').filter(Boolean).slice(0, 8).map((word) => word.replace(/[\\%_]/g, '\\$&'));

export const mediaRow = (file: MediaFile): MediaRow => ({ id: file.id, width: file.width, height: file.height, widths: file.widths, alt: read<Localized>(file.alt) });
export const image = (file: MediaFile | null, locale: Locale): ImageRef | null => file && { id: file.id, width: file.width, height: file.height, widths: file.widths, alt: text(file.alt, locale) };

/** Əsas mətnləri tərcümə olunmuş dillər. */
export const translatedIn = (...fields: Prisma.JsonValue[]): Locale[] => LOCALES.filter((locale) => fields.every((field) => (field as Localized)[locale] || !(field as Localized).az));
