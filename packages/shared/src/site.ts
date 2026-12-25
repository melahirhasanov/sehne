import { z } from 'zod';
import type { MediaRow, ImageRef } from './events.js';
import { localized, localizedRequired, slugify } from './locale.js';

/** Ana səhifənin hazır bölmələri. "text" bölməsini admin özü yazır, bir neçə ola bilər. */
export const HOME_KINDS = ['events', 'courses', 'wish', 'archive', 'text'] as const;
export type HomeKind = (typeof HOME_KINDS)[number];
/** Boş mətn: saytın öz mətni göstərilir. */
const href = z.string().trim().max(300).refine((value) => value === '' || /^(\/(?!\/)|https:\/\/|#)/.test(value), 'Link / və ya https:// ilə başlamalıdır');
export const homeSchema = z.object({
  hero: z.object({ title: localized(80), text: localized(240), button: localized(40), imageId: z.uuid().nullable() }),
  sections: z.array(z.object({ kind: z.enum(HOME_KINDS), visible: z.boolean(), title: localized(120), text: localized(3000), button: localized(40), href, imageId: z.uuid().nullable() })).min(1, 'Ən azı bir bölmə qalmalıdır').max(20, 'Ən çox 20 bölmə'),
}).superRefine((home, ctx) => {
  home.sections.forEach((section, index) => {
    const at = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path: ['sections', index, ...path], message });
    if (section.kind === 'text' && !section.title.az) at(['title', 'az'], 'Başlığı yaz');
    if (section.kind === 'text' && section.button.az && !section.href) at(['href'], 'Düymənin linkini yaz');
    if (section.kind !== 'text' && home.sections.findIndex((other) => other.kind === section.kind) !== index) at(['title', 'az'], 'Bu bölmə artıq var');
  });
});
export type HomeInput = z.infer<typeof homeSchema>;
export type AdminHome = HomeInput & { images: MediaRow[] };

export const siteSettingsSchema = z.object({
  phone: z.string().trim().max(40), email: z.union([z.literal(''), z.email('E-poçtu tam yaz')]), address: localized(200),
  instagram: href, facebook: href, youtube: href, telegram: href,
  banner: z.object({ visible: z.boolean(), text: localized(200), href }),
  seo: z.object({ title: localized(70), description: localized(180) }),
  /** Sayt təmirdədir: açıq səhifələrin yerinə qısa mesaj */
  maintenance: z.boolean(),
  /** Sertifikatda imza sətri */
  signer: z.object({ name: z.string().trim().max(80), role: localized(80) }),
  /** Borc bu qədər gündən çox gecikəndə qrupun materialları bağlanır. null: bağlanmır. */
  blockAfterDays: z.number().int().min(1).max(90).nullable(),
}).refine((value) => !value.banner.visible || value.banner.text.az, { path: ['banner', 'text', 'az'], message: 'Elanın mətnini yaz' });
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

/** Bu səhifələr saytın kodunda var, admin eyni ünvanla səhifə yarada bilməz. */
export const RESERVED_SLUGS = ['tedbirler', 'qonaqlar', 'arxiv', 'kurslar', 'tedbir-teskil-et', 'kimi-gormek-isteyirsen', 'sertifikat', 'gorus', 'bilet', 'sifaris', 'odenis', 'odenisler', 'novbe', 'devet', 'admin', 'daxil-ol', 'sifre', 'hesab', 'muellim', 'sagird', 'valideyn', 'otaq', 'qosul', 'dizayn', 'bildirisler', 'api', 'og', 'ru', 'en', 'az'];
/** Altlıqdakı əsas səhifələr. Silinmir, yalnız gizlədilir. */
export const FIXED_PAGES = ['haqqimizda', 'elaqe', 'qaydalar', 'mexfilik'];
export const pageInputSchema = z.object({
  slug: z.string().trim().max(80).refine((value) => value !== '' && slugify(value) === value, 'Yalnız kiçik latın hərfi, rəqəm və tire').refine((value) => !RESERVED_SLUGS.includes(value), 'Bu ünvan saytda artıq var'),
  title: localizedRequired(120, 'Başlığı yaz'), body: localized(30_000), visible: z.boolean(), inMenu: z.boolean(),
}).refine((page) => !page.visible || page.body.az, { path: ['body', 'az'], message: 'Saytda göstərmək üçün mətni yaz' });
export type PageInput = z.infer<typeof pageInputSchema>;
export type AdminPage = PageInput & { id: string; fixed: boolean; updatedAt: string };

export type HomeSection = { kind: HomeKind; title: string; text: string; button: string; href: string; image: ImageRef | null };
export type HomeData = { hero: { title: string; text: string; button: string; image: ImageRef | null }; sections: HomeSection[] };
export type SiteData = { maintenance: boolean; banner: { text: string; href: string } | null; phone: string; email: string; address: string; links: { name: 'instagram' | 'facebook' | 'youtube' | 'telegram'; url: string }[]; pages: { slug: string; title: string; inMenu: boolean }[]; seo: { title: string; description: string } };
export type PageData = { slug: string; title: string; body: string; updatedAt: string; translated: boolean };

export const TRASH_TYPES = ['event', 'guest', 'venue', 'promo', 'page'] as const;
export type TrashType = (typeof TRASH_TYPES)[number];
export type TrashRow = { id: string; type: TrashType; name: string; author: string; deletedAt: string; until: string };

export const adminSearchSchema = z.object({ q: z.string().trim().max(80) });
export type SearchHit = { type: 'event' | 'user' | 'order' | 'guest' | 'course' | 'request'; title: string; note: string; href: string };
