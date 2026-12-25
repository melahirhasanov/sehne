'use client';

import type { MeetingMessageRow } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useDates } from '@/lib/use-dates';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';

export function MeetChat({ messages, onSend }: { messages: MeetingMessageRow[]; onSend: (text: string) => Promise<void> }) {
  const t = useTranslations('room');
  const { time } = useDates();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const last = messages.at(-1)?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setFailure(null);
    await onSend(text.trim()).then(() => setText(''), (reason: Error) => setFailure(reason.message));
    setBusy(false);
  };
  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto]">
      <ol ref={list} role="log" tabIndex={0} aria-label={t('chat')} className="grid content-start gap-4 overflow-y-auto p-4">
        {!messages.length && <li className="text-muted">{t('chatEmpty')}</li>}
        {messages.map((message) => <li key={message.id}><p className="text-sm"><b>{message.mine ? t('you') : message.name}</b>{message.host && !message.mine && `, ${t('teacher')}`} <span className="text-muted">{time(message.at)}</span></p><p className="break-words whitespace-pre-line">{message.text}</p></li>)}
      </ol>
      <form noValidate className="grid gap-3 border-t border-line p-4" onSubmit={(event) => void send(event)}>
        <Field label={t('message')} autoComplete="off" maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />
        {failure && <Notice tone="bad">{failure}</Notice>}
        <Button type="submit" loading={busy}>{t('send')}</Button>
      </form>
    </div>
  );
}
