import { z } from 'zod';
import type { EventCard, EventTypeRef, ImageRef, MediaRow } from './events.js';
import { DEFAULT_LOCALE, type Locale, LOCALES, type Localized, localized, localizedRequired } from './locale.js';

export const PDF_MAX_BYTES = 25 * 1024 * 1024;
export const MAX_PHOTOS = 60;

/** Yalnız YouTube və Vimeo: başqa saytın kodu səhifəyə düşmür. Tanınmayan link null qaytarır. */
export function videoEmbed(url: string): string | null {
  const found = /^https:\/\/(?:www\.|m\.)?(youtu\.be|youtube\.com|vimeo\.com)\/([^?#]*)(?:\?([^#]*))?/i.exec(url);
  if (!found) return null;
  const host = found[1]!.toLowerCase();
  const [first = '', second = ''] = found[2]!.split('/').filter(Boolean);
  if (host === 'vimeo.com') return /^\d{5,12}$/.test(first) ? `https://player.vimeo.com/video/${first}?dnt=1${/^[\da-f]{6,16}$/.test(second) ? `&h=${second}` : ''}` : null;
  const watch = /(?:^|&)v=([^&]*)/.exec(found[3] ?? '')?.[1] ?? '';
  const id = host === 'youtu.be' ? first : first === 'watch' ? watch : ['embed', 'shorts', 'live'].includes(first) ? second : '';
  return /^[\w-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

const id = z.uuid();
const lang = z.enum(LOCALES).default(DEFAULT_LOCALE);
export const archiveInputSchema = z.object({
  visible: z.boolean(),
  text: localized(4000),
  photoIds: z.array(id).max(MAX_PHOTOS, `Ən çox ${MAX_PHOTOS} foto`).refine((list) => new Set(list).size === list.length, 'Foto təkrarlanır'),
  videos: z.array(z.object({ title: localizedRequired(140, 'Videonun adını yaz'), url: z.string().trim().max(300).refine((url) => videoEmbed(url) !== null, 'YouTube və ya Vimeo linkini yapışdır') })).max(20),
  files: z.array(z.object({ id, title: localizedRequired(140, 'Təqdimatın adını yaz') })).max(20),
});
export type ArchiveInput = z.infer<typeof archiveInputSchema>;
export const archiveQuerySchema = z.object({ lang, year: z.coerce.number().int().min(2000).max(2200).optional(), page: z.coerce.number().int().min(1).max(100_000).default(1) });

export type ArchiveCounts = { photos: number; videos: number; files: number };
export type ArchiveCard = { slug: string; title: string; startsAt: string; type: EventTypeRef; venue: string | null; guests: string[]; image: ImageRef | null; counts: ArchiveCounts };
export type ArchiveList = { items: ArchiveCard[]; total: number; page: number; pageSize: number; years: number[] };
export type ArchivePageData = {
  event: Pick<EventCard, 'slug' | 'title' | 'summary' | 'startsAt' | 'endsAt' | 'venue' | 'guests' | 'type'>;
  text: string;
  photos: ImageRef[];
  videos: { title: string; embed: string }[];
  files: { id: string; title: string; size: number }[];
  updatedAt: string;
  locales: Locale[];
};
export type AdminArchiveFile = { id: string; size: number; title: Localized };
export type AdminArchive = Omit<ArchiveInput, 'photoIds' | 'files'> & { title: string; slug: string; ended: boolean; onSite: boolean; photos: MediaRow[]; files: AdminArchiveFile[] };
