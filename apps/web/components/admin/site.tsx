'use client';

import { type AdminHome, type AdminPage, EMPTY_TEXT, type HomeInput, homeSchema, type Locale, LOCALES, type Localized, type MediaRow, type PageInput, pageInputSchema, type SiteSettings, siteSettingsSchema, slugify } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { NumberField } from '../ui/number-field';
import { Empty } from '../ui/table';
import { BackLink, move, RowTools, SaveBar } from './form-parts';
import { ImagePicker, saveAlt } from './image-picker';

function View({ href }: { href: string }) {
  const t = useTranslations('adminSite');
  return <Button asChild variant="secondary"><a href={href} target="_blank" rel="noreferrer">{t('view')}<ExternalLink aria-hidden className="size-5" /></a></Button>;
}

// Ana səhifə

type HomeRow = Omit<HomeInput['sections'][number], 'imageId'> & { image: MediaRow | null; /** Yalnız formada: sıra dəyişəndə açıq hissə qarışmasın */ key: number };
type HomeDraft = { hero: Omit<HomeInput['hero'], 'imageId'> & { image: MediaRow | null }; sections: HomeRow[] };
let keys = 0;
const homeDraft = ({ hero: { imageId, ...hero }, sections, images }: AdminHome): HomeDraft => {
  const find = (id: string | null) => images.find((image) => image.id === id) ?? null;
  return { hero: { ...hero, image: find(imageId) }, sections: sections.map(({ imageId: id, ...section }) => ({ ...section, image: find(id), key: ++keys })) };
};
const homeInput = ({ hero: { image, ...hero }, sections }: HomeDraft) => ({ hero: { ...hero, imageId: image?.id ?? null }, sections: sections.map(({ image: photo, ...section }) => ({ ...section, imageId: photo?.id ?? null })) });
const NEW_TEXT = (): HomeRow => ({ kind: 'text', visible: true, title: EMPTY_TEXT, text: EMPTY_TEXT, button: EMPTY_TEXT, href: '', image: null, key: ++keys });

function HomeForm({ data, reload }: { data: AdminHome; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminSite');
  const [initial] = useState(() => homeDraft(data));
  const [saved, setSaved] = useState(initial);
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  // Yeni bölmə açıq gəlir və başlıq yazılanda bağlanmır.
  const [opened, setOpened] = useState<number[]>([]);
  const { value, set, errors, ...draft } = useDraft(initial);
  const name = (row: HomeRow) => (row.kind === 'text' ? row.title.az || t('newText') : t(`kinds.${row.kind}`));
  const update = (index: number, changes: Partial<HomeRow>) => set({ sections: value.sections.map((row, position) => (position === index ? { ...row, ...changes } : row)) });
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(homeSchema, async (body) => {
      const before = new Map([saved.hero.image, ...saved.sections.map((row) => row.image)].filter((image) => image !== null).map((image) => [image.id, image]));
      for (const image of [value.hero.image, ...value.sections.map((row) => row.image)]) if (image) await saveAlt(image, before.get(image.id) ?? null);
      await api('/admin/home', { method: 'PUT', body });
      setSaved(value);
      await reload();
      setDone(t('homeSaved'));
    }, homeInput(value));
    if (!ok) focusFirstError();
  };
  const text = { lang, errors };
  return (
    <>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => value.sections.some((row) => row.kind === 'text' && row.visible && !row.title[locale]))} /></div>
      <Section title={t('hero')} text={t('heroText')}>
        <div className="grid gap-5">
          <LocalizedField {...text} label={t('title')} hint={t('blank')} name="hero.title" value={value.hero.title} onChange={(title) => set({ hero: { ...value.hero, title } })} />
          <LocalizedField {...text} multiline label={t('text')} hint={t('blank')} name="hero.text" value={value.hero.text} onChange={(next) => set({ hero: { ...value.hero, text: next } })} />
          <LocalizedField {...text} label={t('button')} hint={t('blank')} name="hero.button" value={value.hero.button} onChange={(button) => set({ hero: { ...value.hero, button } })} />
          <ImagePicker label={t('addImage')} hint={t('heroImage')} lang={lang} value={value.hero.image} onChange={(image) => set({ hero: { ...value.hero, image } })} />
        </div>
      </Section>
      <Section title={t('sections')} text={t('sectionsText')}>
        <div className="grid justify-items-start gap-5">
          <ol className="w-full border-t border-line">
            {value.sections.map((row, index) => (
              <li key={row.key} className="border-b border-line py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  <span className="text-lg font-semibold break-words">{index + 1}. {name(row)}</span>
                  <div className="flex flex-wrap items-center gap-x-4"><Check checked={row.visible} aria-label={t('showNamed', { name: name(row) })} onChange={(event) => update(index, { visible: event.target.checked })}>{t('show')}</Check><RowTools name={name(row)} index={index} count={value.sections.length} onMove={(to) => set({ sections: move(value.sections, index, to) })} onRemove={row.kind === 'text' ? () => set({ sections: value.sections.filter((_, position) => position !== index) }) : undefined} /></div>
                </div>
                <details open={Object.keys(errors).some((path) => path.startsWith(`sections.${index}.`)) || opened.includes(row.key) || undefined} onToggle={(event) => { const isOpen = event.currentTarget.open; setOpened((list) => (isOpen === list.includes(row.key) ? list : isOpen ? [...list, row.key] : list.filter((key) => key !== row.key))); }}>
                  <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">{t('editSection')}</summary>
                  <div className="grid gap-5 py-3">
                    <LocalizedField {...text} label={t('title')} hint={row.kind === 'text' ? undefined : t('blank')} name={`sections.${index}.title`} value={row.title} onChange={(title) => update(index, { title })} />
                    <LocalizedField {...text} multiline label={t('text')} hint={row.kind === 'text' ? undefined : t('blank')} name={`sections.${index}.text`} value={row.text} onChange={(next) => update(index, { text: next })} />
                    {row.kind === 'text' && (
                      <>
                        <div className="grid gap-5 sm:grid-cols-2"><LocalizedField {...text} label={t('button')} hint={t('buttonHint')} name={`sections.${index}.button`} value={row.button} onChange={(button) => update(index, { button })} /><Field label={t('href')} hint={t('hrefHint')} value={row.href} error={errors[`sections.${index}.href`]} onChange={(event) => update(index, { href: event.target.value })} /></div>
                        <ImagePicker label={t('addImage')} hint={t('imageHint')} lang={lang} value={row.image} onChange={(image) => update(index, { image })} />
                      </>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ol>
          <Button variant="secondary" onClick={() => { const row = NEW_TEXT(); setOpened([...opened, row.key]); set({ sections: [...value.sections, row] }); }}>{t('addText')}</Button>
        </div>
      </Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={errors.sections ?? draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function HomeEditor() {
  const t = useTranslations('adminSite');
  const query = useQuery({ queryKey: ['admin-home'], queryFn: () => api<AdminHome>('/admin/home'), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><PageHead title={t('home')} text={t('homeText')}><View href="/" /></PageHead><Loadable query={query}>{(data) => <HomeForm data={data} reload={query.refetch} />}</Loadable></>;
}

// Əlaqə, elan, axtarış, təmir

const LINKS = ['instagram', 'facebook', 'youtube', 'telegram'] as const;
function SettingsForm({ data, reload }: { data: SiteSettings; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminSite');
  const me = useCurrentUser();
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const { value, set, errors, ...draft } = useDraft<SiteSettings>(data);
  const save = async () => {
    setDone(null);
    if (!(await draft.submit(siteSettingsSchema, async (body) => { await api('/admin/site', { method: 'PUT', body }); await reload(); setDone(t('settingsSaved')); }))) focusFirstError();
  };
  const text = { lang, errors };
  const money = me.permissions.includes('finance.manage');
  return (
    <>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => (value.address.az && !value.address[locale]) || (value.banner.visible && !value.banner.text[locale]))} /></div>
      <Section title={t('contact')} text={t('contactText')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('phone')} type="tel" maxLength={40} value={value.phone} error={errors.phone} onChange={(event) => set({ phone: event.target.value })} />
          <Field label={t('email')} type="email" value={value.email} error={errors.email} onChange={(event) => set({ email: event.target.value })} />
          <div className="sm:col-span-2"><LocalizedField {...text} label={t('address')} name="address" value={value.address} onChange={(address) => set({ address })} /></div>
          {LINKS.map((name) => <Field key={name} label={t(`social.${name}`)} type="url" inputMode="url" placeholder={`https://${name === 'telegram' ? 't.me' : `${name}.com`}/...`} value={value[name]} error={errors[name]} onChange={(event) => set({ [name]: event.target.value })} />)}
        </div>
      </Section>
      <Section title={t('banner')} text={t('bannerText')}>
        <div className="grid gap-5"><Check checked={value.banner.visible} onChange={(event) => set({ banner: { ...value.banner, visible: event.target.checked } })}>{t('bannerOn')}</Check><LocalizedField {...text} label={t('text')} name="banner.text" value={value.banner.text} onChange={(next) => set({ banner: { ...value.banner, text: next } })} /><Field label={t('href')} hint={t('hrefHint')} value={value.banner.href} error={errors['banner.href']} onChange={(event) => set({ banner: { ...value.banner, href: event.target.value } })} /></div>
      </Section>
      <Section title={t('seo')} text={t('seoText')}>
        <div className="grid gap-5"><LocalizedField {...text} label={t('title')} hint={t('blank')} name="seo.title" value={value.seo.title} onChange={(title) => set({ seo: { ...value.seo, title } })} /><LocalizedField {...text} multiline label={t('description')} hint={t('blank')} name="seo.description" value={value.seo.description} onChange={(description) => set({ seo: { ...value.seo, description } })} /></div>
      </Section>
      <Section title={t('signer')} text={t('signerText')}>
        <div className="grid gap-5 sm:grid-cols-2"><Field label={t('signerName')} maxLength={80} value={value.signer.name} error={errors['signer.name']} onChange={(event) => set({ signer: { ...value.signer, name: event.target.value } })} /><LocalizedField {...text} label={t('signerRole')} name="signer.role" value={value.signer.role} onChange={(role) => set({ signer: { ...value.signer, role } })} /></div>
      </Section>
      <Section title={t('block')} text={t('blockText')}>
        <div className="grid gap-4 sm:max-w-md">
          <Check checked={value.blockAfterDays !== null} disabled={!money} onChange={(event) => set({ blockAfterDays: event.target.checked ? 14 : null })}>{t('blockOn')}</Check>
          {value.blockAfterDays !== null && <NumberField label={t('blockDays')} disabled={!money} value={value.blockAfterDays} error={errors.blockAfterDays} onChange={(days) => set({ blockAfterDays: days ?? NaN })} />}
          {!money && <p className="text-muted">{t('blockNoAccess')}</p>}
        </div>
      </Section>
      <Section title={t('maintenance')} text={t('maintenanceText')}><Check checked={value.maintenance} onChange={(event) => set({ maintenance: event.target.checked })}>{t('maintenanceOn')}</Check></Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function SiteSettingsPage() {
  const t = useTranslations('adminSite');
  const query = useQuery({ queryKey: ['admin-site'], queryFn: () => api<SiteSettings>('/admin/site'), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><PageHead title={t('settings')} text={t('settingsText')} /><Loadable query={query}>{(data) => <SettingsForm data={data} reload={query.refetch} />}</Loadable></>;
}

// Sabit səhifələr

export function Pages() {
  const t = useTranslations('adminSite');
  const query = useQuery({ queryKey: ['admin-pages'], queryFn: () => api<AdminPage[]>('/admin/pages'), staleTime: 0 });
  return (
    <>
      <PageHead title={t('pages')} text={t('pagesText')}><Button asChild><Link href="/admin/sehifeler/yeni">{t('newPage')}</Link></Button></PageHead>
      <Loadable query={query}>
        {(rows) => !rows.length ? <Empty title={t('noPages')} text={t('noPagesText')} /> : <ul className="border-t border-line">{rows.map((row) => <li key={row.id} className="border-b border-line"><Link href={`/admin/sehifeler/${row.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{row.title.az}</span><span className="break-all text-muted">/{row.slug}</span></span><span className={row.visible ? 'text-muted' : 'font-medium text-warn'}>{t(!row.visible ? 'pageHidden' : row.inMenu ? 'pageInMenu' : 'pageShown')}</span></Link></li>)}</ul>}
      </Loadable>
    </>
  );
}

const NEW_PAGE: PageInput = { slug: '', title: EMPTY_TEXT, body: EMPTY_TEXT, visible: false, inMenu: false };
function PageForm({ page, reload }: { page: AdminPage | null; reload?: () => Promise<unknown> }) {
  const t = useTranslations('adminSite');
  const router = useRouter();
  const queries = useQueryClient();
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const [touched, setTouched] = useState(page !== null);
  const { value, set, errors, ...draft } = useDraft<PageInput>(page ? { slug: page.slug, title: page.title, body: page.body, visible: page.visible, inMenu: page.inMenu } : NEW_PAGE);
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(pageInputSchema, async (body) => {
      const { id } = await api<{ id: string }>(page ? `/admin/pages/${page.id}` : '/admin/pages', { method: page ? 'PUT' : 'POST', body });
      await queries.invalidateQueries({ queryKey: ['admin-pages'] });
      if (!page) return router.replace(`/admin/sehifeler/${id}`);
      await reload?.();
      setDone(t('pageSaved'));
    });
    if (!ok) focusFirstError();
  };
  const title = (next: Localized) => set({ title: next, ...(!touched && { slug: slugify(next.az) }) });
  return (
    <>
      <PageHead title={page?.title.az ?? t('newPage')}>{page?.visible && <View href={`/${page.slug}`} />}</PageHead>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !value.title[locale] || !value.body[locale])} /></div>
      <Section title={t('content')} text={t('contentText')}>
        <div className="grid gap-5"><LocalizedField label={t('title')} name="title" lang={lang} errors={errors} value={value.title} onChange={title} /><LocalizedField multiline label={t('text')} hint={t('bodyHint')} name="body" lang={lang} errors={errors} value={value.body} onChange={(body) => set({ body })} /></div>
      </Section>
      <Section title={t('place')}>
        <div className="grid gap-3"><Field label={t('slug')} hint={t(page?.fixed ? 'slugFixed' : 'slugHint')} disabled={page?.fixed} value={value.slug} error={errors.slug} onChange={(event) => { setTouched(true); set({ slug: event.target.value }); }} /><Check checked={value.visible} onChange={(event) => set({ visible: event.target.checked })}>{t('visible')}</Check><Check checked={value.inMenu} onChange={(event) => set({ inMenu: event.target.checked })}>{t('inMenu')}</Check></div>
      </Section>
      {page && !page.fixed && <Section title={t('deletePage')}><Confirm label={t('deletePage')} title={t('deletePageTitle', { name: page.title.az })} text={t('deletePageText')} action={async () => { await api(`/admin/pages/${page.id}`, { method: 'DELETE' }); await queries.invalidateQueries({ queryKey: ['admin-pages'] }); router.push('/admin/sehifeler'); }} /></Section>}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function PageEditor({ id }: { id: string }) {
  const t = useTranslations('adminSite');
  const query = useQuery({ queryKey: ['admin-page', id], queryFn: () => api<AdminPage>(`/admin/pages/${id}`), enabled: id !== 'yeni', refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><BackLink href="/admin/sehifeler">{t('pages')}</BackLink>{id === 'yeni' ? <PageForm page={null} /> : <Loadable query={query}>{(page) => <PageForm key={page.id} page={page} reload={query.refetch} />}</Loadable>}</>;
}
