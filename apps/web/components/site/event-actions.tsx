'use client';

import { Map as MapIcon, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../ui/button';

export function ShareButton({ title, url }: { title: string; url: string }) {
  const t = useTranslations('event');
  const [message, setMessage] = useState('');
  const share = async () => {
    setMessage('');
    if (typeof navigator.share === 'function') {
      try {
        return await navigator.share({ title, url });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage(t('copied'));
    } catch {
      setMessage(t('copyFailed', { url }));
    }
  };
  return <div><Button variant="secondary" onClick={() => void share()}><Share2 aria-hidden className="size-5" />{t('share')}</Button><p role="status" className="mt-2 break-words empty:mt-0">{message}</p></div>;
}

/** Xəritə yalnız istəyəndə yüklənir: səhifə yüngül qalır, üçüncü tərəfə icazəsiz sorğu getmir. */
export function VenueMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const t = useTranslations('event');
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="secondary" onClick={() => setOpen(true)}><MapIcon aria-hidden className="size-5" />{t('showMap')}</Button>;
  const box = [lng - 0.006, lat - 0.004, lng + 0.006, lat + 0.004].join(',');
  return <iframe title={t('mapTitle', { name })} src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(box)}&layer=mapnik&marker=${lat}%2C${lng}`} className="h-72 w-full border border-line" />;
}
