'use client';

import { useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { type ReactNode, useState } from 'react';
import { messageOf } from '@/lib/form';
import { useMode } from '@/lib/mode';
import { themeStyle } from '@/lib/theme';
import { Button } from './button';
import { Notice } from './notice';

export function Modal({ trigger, title, text, open, onOpenChange, children }: { trigger: ReactNode; title: string; text: string; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const [mode] = useMode();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="theme fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100svh-2rem)] w-[min(32rem,calc(100vw-2rem))] -translate-1/2 gap-4 overflow-y-auto p-6 sm:p-8" style={themeStyle(mode)}>
          <Dialog.Title className="text-3xl">{title}</Dialog.Title>
          <Dialog.Description className="text-lg">{text}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Nəticəsi olan əməliyyat: nə baş verəcəyi yazılır, xəta pəncərənin içində qalır. */
export function Confirm({ label, title, text, action }: { label: string; title: string; text: string; action: () => Promise<unknown> }) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setOpen(false);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal trigger={<Button variant="secondary">{label}</Button>} title={title} text={text} open={open} onOpenChange={(next) => { setOpen(next); setError(null); }}>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button loading={busy} onClick={() => void run()}>{label}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{t('cancel')}</Button>
      </div>
    </Modal>
  );
}
