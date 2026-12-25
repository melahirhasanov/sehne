'use client';

import { type AdminArchive, type AdminArchiveFile, type ArchiveInput, archiveInputSchema, EMPTY_TEXT, IMAGE_MAX_BYTES, type Locale, LOCALES, MAX_PHOTOS, type MediaRow, PDF_MAX_BYTES } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { Notice } from '../ui/notice';
import { Picture } from '../ui/picture';
import { BackLink, move, Rows, RowTools, SaveBar } from './form-parts';
import { saveAlt } from './image-picker';

type Draft = Omit<ArchiveInput, 'files'> & { photos: MediaRow[]; files: AdminArchiveFile[] };

/** Bir neçə fayl seçilir və növbə ilə yüklənir. Biri alınmasa da, qalanları davam edir. */
function Upload({ label, accept, maxBytes, tooBig, send }: { label: string; accept: string; maxBytes: number; tooBig: string; send: (file: File) => Promise<void> }) {
  const t = useTranslations('adminArchive');
  const id = useId();
  const [progress, setProgress] = useState<{ now: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const run = async (files: File[]) => {
    const failed: string[] = [];
    setFailures([]);
    for (const [index, file] of files.entries()) {
      setProgress({ now: index + 1, total: files.length });
      if (file.size > maxBytes) failed.push(t('failed', { name: file.name, reason: tooBig }));
      else await send(file).catch((error: unknown) => failed.push(t('failed', { name: file.name, reason: messageOf(error) })));
    }
    setProgress(null);
    setFailures(failed);
  };
  return (
    <div className="mt-4 grid justify-items-start gap-3">
      <label htmlFor={id} className="inline-flex min-h-12 items-center gap-2 border border-current px-6 font-semibold hover:bg-surface has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
        {progress && <LoaderCircle aria-hidden className="size-5 animate-spin" />}<span role="status">{progress ? t('uploading', progress) : label}</span>
        <input id={id} type="file" multiple className="sr-only" accept={accept} disabled={progress !== null} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) void run(files); }} />
      </label>
      {failures.map((text) => <Notice key={text} tone="bad">{text}</Notice>)}
    </div>
  );
}

function Editor({ id, data, reload }: { id: string; data: AdminArchive; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminArchive');
  const image = useTranslations('image');
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const draft = useDraft<Draft>({ visible: data.visible, text: data.text, videos: data.videos, files: data.files, photos: data.photos, photoIds: data.photos.map((photo) => photo.id) });
  const { value, set, errors } = draft;
  const text = { lang, errors };
  const setPhotos = (photos: MediaRow[]) => set({ photos, photoIds: photos.map((photo) => photo.id) });
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(archiveInputSchema, async (body) => {
      for (const photo of value.photos) await saveAlt(photo, data.photos.find((item) => item.id === photo.id) ?? null);
      await api(`/admin/events/${id}/archive`, { method: 'PUT', body });
      await reload();
      setDone(t('saved'));
    });
    if (!ok) focusFirstError();
  };
  const post = <T,>(path: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return api<T>(path, { method: 'POST', body });
  };
  const missing = LOCALES.filter((locale) => (value.text.az && !value.text[locale]) || [...value.videos, ...value.files].some((item) => !item.title[locale]));
  return (
    <>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={missing} /></div>
      <Section title={t('show')} text={t('showText')}>
        <div className="grid justify-items-start gap-4">
          <Check checked={value.visible} onChange={(event) => set({ visible: event.target.checked })}>{t('visible')}</Check>
          {!data.ended ? <Notice>{t('notEnded')}</Notice> : !data.onSite && <Notice>{t('notOnSite')}</Notice>}
          {data.visible && data.ended && data.onSite && <Button asChild variant="secondary"><a href={`/arxiv/${data.slug}`} target="_blank" rel="noreferrer">{t('view')}<ExternalLink aria-hidden className="size-5" /></a></Button>}
        </div>
      </Section>
      <Section title={t('text')} text={t('textText')}><LocalizedField {...text} multiline label={t('textLabel')} name="text" value={value.text} onChange={(next) => set({ text: next })} /></Section>
      <Section title={t('photos')} text={t('photosText', { max: MAX_PHOTOS })}>
        {value.photos.length ? (
          <ol className="border-t border-line">
            {value.photos.map((photo, index) => (
              <li key={photo.id} className="grid items-start gap-4 border-b border-line py-4 sm:grid-cols-[9rem_1fr_auto]">
                <Picture image={photo} alt="" sizes="9rem" className="aspect-[3/2] w-36 object-cover" />
                <LocalizedField label={t('alt')} name="alt" lang={lang} value={photo.alt} onChange={(alt) => setPhotos(value.photos.map((item) => (item.id === photo.id ? { ...item, alt } : item)))} errors={{}} />
                <RowTools name={photo.alt.az || t('photo', { number: index + 1 })} index={index} count={value.photos.length} onMove={(to) => setPhotos(move(value.photos, index, to))} onRemove={() => setPhotos(value.photos.filter((item) => item.id !== photo.id))} />
              </li>
            ))}
          </ol>
        ) : <p className="text-muted">{t('noPhotos')}</p>}
        {errors.photoIds && <Notice tone="bad" className="mt-4">{errors.photoIds}</Notice>}
        <Upload label={t('addPhotos')} accept="image/jpeg,image/png,image/webp,image/avif" maxBytes={IMAGE_MAX_BYTES} tooBig={image('tooBig')} send={async (file) => { const photo = await post<MediaRow>('/admin/media', file); draft.change((now) => ({ ...now, photos: [...now.photos, photo], photoIds: [...now.photoIds, photo.id] })); }} />
      </Section>
      <Section title={t('videos')} text={t('videosText')}>
        <Rows movable items={value.videos} onChange={(videos) => set({ videos })} empty={t('noVideos')} add={t('addVideo')} name={(item, index) => item.title.az || t('video', { number: index + 1 })} create={() => ({ title: EMPTY_TEXT, url: '' })}>
          {(item, update, index) => (
            <>
              <LocalizedField {...text} label={t('videoTitle')} name={`videos.${index}.title`} value={item.title} onChange={(title) => update({ title })} />
              <Field label={t('videoUrl')} type="url" inputMode="url" value={item.url} error={errors[`videos.${index}.url`]} onChange={(event) => update({ url: event.target.value })} />
            </>
          )}
        </Rows>
      </Section>
      <Section title={t('files')} text={t('filesText')}>
        {value.files.length ? (
          <ol className="border-t border-line">
            {value.files.map((file, index) => (
              <li key={file.id} className="grid items-start gap-4 border-b border-line py-4 sm:grid-cols-[1fr_auto]">
                <div className="grid justify-items-start gap-1"><div className="w-full"><LocalizedField {...text} label={t('fileTitle')} name={`files.${index}.title`} value={file.title} onChange={(title) => set({ files: value.files.map((item) => (item.id === file.id ? { ...item, title } : item)) })} /></div><a href={`/api/v1/admin/archive-files/${file.id}`} className="nums inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('open')} ({Math.max(0.1, file.size / 1_048_576).toFixed(1)} MB)</a></div>
                <RowTools name={file.title.az || t('file', { number: index + 1 })} index={index} count={value.files.length} onMove={(to) => set({ files: move(value.files, index, to) })} onRemove={() => set({ files: value.files.filter((item) => item.id !== file.id) })} />
              </li>
            ))}
          </ol>
        ) : <p className="text-muted">{t('noFiles')}</p>}
        <Upload label={t('addFile')} accept="application/pdf" maxBytes={PDF_MAX_BYTES} tooBig={t('tooBig')} send={async (file) => { const row = await post<{ id: string; size: number }>(`/admin/events/${id}/archive/files`, file); draft.change((now) => ({ ...now, files: [...now.files, { ...row, title: { ...EMPTY_TEXT, az: file.name.replace(/\.pdf$/i, '').slice(0, 140) } }] })); }} />
      </Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}

export function ArchiveEditor({ id }: { id: string }) {
  const t = useTranslations('adminArchive');
  const archive = useQuery({ queryKey: ['archive', id], queryFn: () => api<AdminArchive>(`/admin/events/${id}/archive`), refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  return <Loadable query={archive}>{(data) => <><BackLink href={`/admin/tedbirler/${id}`}>{data.title}</BackLink><PageHead title={t('title', { name: data.title })} /><Editor id={id} data={data} reload={archive.refetch} /></>}</Loadable>;
}
