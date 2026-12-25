'use client';

import type { RecordingRow } from '@sehne/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useLabels } from '@/lib/use-labels';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Notice } from '../ui/notice';
import { LIST } from './parts';

function Row({ item, onRemoved }: { item: RecordingRow; onRemoved?: () => Promise<unknown> }) {
  const { t, size } = useCourse();
  const { dateTime } = useLabels();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    setBusy(true);
    setError(null);
    await api<{ url: string }>(`/recordings/${item.id}/link`).then((link) => setUrl(link.url), (reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return (
    <li className="grid gap-4 border-b border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="font-semibold">{dateTime(item.startedAt)}</p><p className="nums text-muted">{t('minutes', { count: Math.max(1, Math.round(item.seconds / 60)) })}, {size(item.size)}</p></div>
        <div className="flex flex-wrap gap-3">
          {item.ready ? !url && <Button variant="secondary" loading={busy} onClick={() => void open()}>{t('watch')}</Button> : <span className="font-medium">{t('recordingNow')}</span>}
          {item.ready && onRemoved && <Confirm label={t('delete')} title={t('deleteRecording')} text={t('deleteRecordingText')} action={async () => { await api(`/teacher/recordings/${item.id}`, { method: 'DELETE' }); await onRemoved(); }} />}
        </div>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {/* Danışıq yazısının altyazısı yoxdur, bunu demək olmayan altyazı göstərməkdən düzdür. */}
      {url && <video controls autoPlay playsInline src={url} aria-label={t('recordingOf', { date: dateTime(item.startedAt) })} className="aspect-video w-full max-w-4xl border border-line bg-ink" onError={() => { setUrl(null); setError(t('recordingFailed')); }} />}
    </li>
  );
}
export function Recordings({ rows, onRemoved }: { rows: RecordingRow[]; onRemoved?: () => Promise<unknown> }) {
  return <ul className={`w-full ${LIST}`}>{rows.map((item) => <Row key={item.id} item={item} onRemoved={onRemoved} />)}</ul>;
}
