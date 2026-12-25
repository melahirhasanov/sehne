'use client';

import type { ImageRef } from '@sehne/shared';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { themeStyle } from '@/lib/theme';
import { Button } from '../ui/button';
import { Picture } from '../ui/picture';

const tool = 'inline-grid size-12 shrink-0 place-items-center border border-current hover:bg-surface';

export function ArchivePhotos({ title, photos }: { title: string; photos: ImageRef[] }) {
  const t = useTranslations('archive');
  const [at, setAt] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const nameOf = (index: number) => photos[index]!.alt || t('photo', { title, number: index + 1 });
  const move = (by: number) => setAt((current) => (current === null ? null : (current + by + photos.length) % photos.length));
  return (
    <Dialog.Root open={at !== null} onOpenChange={(open) => { if (!open) setAt(null); }}>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {photos.map((photo, index) => (
          <li key={photo.id}><button type="button" aria-label={t('open', { name: nameOf(index) })} onClick={(event) => { opener.current = event.currentTarget; setAt(index); }} className="group block w-full overflow-hidden"><Picture image={photo} alt="" sizes="(min-width: 1280px) 25vw, (min-width: 640px) 33vw, 50vw" className="aspect-[3/2] w-full object-cover transition-[filter] duration-150 group-hover:brightness-110" /></button></li>
        ))}
      </ul>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}
          className="theme fixed inset-0 z-50 grid grid-rows-[1fr_auto] gap-3 p-3 sm:p-5"
          style={themeStyle('dark')}
          onKeyDown={(event) => { if (event.key === 'ArrowRight') move(1); if (event.key === 'ArrowLeft') move(-1); }}
        >
          <div className="min-h-0">{at !== null && <Picture key={at} image={photos[at]!} alt={nameOf(at)} eager sizes="100vw" className="size-full object-contain" />}</div>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Dialog.Title className="truncate font-body text-base font-semibold tracking-normal [font-stretch:normal]">{at !== null && nameOf(at)}</Dialog.Title><p className="nums text-muted" aria-live="polite">{at !== null && t('viewer', { number: at + 1, total: photos.length })}</p></div>
            {photos.length > 1 && <><button type="button" className={tool} aria-label={t('previous')} onClick={() => move(-1)}><ChevronLeft aria-hidden className="size-6" /></button><button type="button" className={tool} aria-label={t('next')} onClick={() => move(1)}><ChevronRight aria-hidden className="size-6" /></button></>}
            <Dialog.Close className={tool} aria-label={t('close')}><X aria-hidden className="size-6" /></Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Kənar sayt yalnız istifadəçi videonu açanda yüklənir. */
export function ArchiveVideo({ video }: { video: { title: string; embed: string } }) {
  const t = useTranslations('archive');
  const [open, setOpen] = useState(false);
  return (
    <figure className="grid gap-3">
      <div className="grid aspect-video place-items-center bg-surface">
        {open ? <iframe src={`${video.embed}${video.embed.includes('?') ? '&' : '?'}autoplay=1`} title={video.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="size-full border-0" /> : <Button variant="secondary" aria-label={t('play', { title: video.title })} onClick={() => setOpen(true)} className="size-20 p-0"><Play aria-hidden className="size-8" /></Button>}
      </div>
      <figcaption className="text-lg font-semibold">{video.title}</figcaption>
    </figure>
  );
}
