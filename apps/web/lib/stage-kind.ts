export const STAGE_KINDS = ['talk', 'signing', 'lecture', 'concert'] as const;
/** Səhnədə nə durur: iki kreslo, imza masası, kürsü və ya konsert işıqları. */
export type StageKind = (typeof STAGE_KINDS)[number];

const BY_TYPE: Record<string, StageKind> = { gorus: 'talk', 'imza-gunu': 'signing', seminar: 'lecture', konfrans: 'lecture', 'master-klass': 'lecture', vebinar: 'lecture', konsert: 'concert' };

/** Adminin əlavə etdiyi yeni tip üçün iki kreslo: ən ümumi səhnədir. */
export const stageKind = (typeSlug: string): StageKind => BY_TYPE[typeSlug] ?? 'talk';

export const PROP_KINDS = ['book', 'mic', 'lights'] as const;
export type PropKind = (typeof PROP_KINDS)[number];
export const propKind = (typeSlug: string): PropKind => ({ signing: 'book', concert: 'lights', talk: 'mic', lecture: 'mic' } as const)[stageKind(typeSlug)];
