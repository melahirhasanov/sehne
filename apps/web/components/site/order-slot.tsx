import type { OrderView } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { focusFirstError } from '@/lib/use-draft';
import { useTicketErrors } from '@/lib/use-ticket-errors';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';
import { SlotPicker } from './slot-picker';

/** Sifarişin imza vaxtı. Vaxt seçilməyibsə (məsələn, növbədən gələn yer), siyahı dərhal açıqdır. */
export function OrderSlot({ token, signing, need, onDone, onFail }: { token: string; signing: NonNullable<OrderView['signing']>; need: number; onDone: (message: string) => Promise<void>; onFail: () => Promise<void> }) {
  const t = useTranslations('signing');
  const close = useTranslations('tickets');
  const explain = useTicketErrors();
  const dates = useDates();
  const { slot, options } = signing;
  const [open, setOpen] = useState(slot === null);
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const chosen = options.find((item) => item.id === value);
    if (!chosen) {
      setError(t('choose'));
      return focusFirstError();
    }
    setBusy(true);
    setFailure(null);
    try {
      await api(`/orders/${token}/slot`, { method: 'PUT', body: { slotId: chosen.id } });
      await onDone(t('changed', { time: dates.hours(chosen) }));
    } catch (reason) {
      setFailure(explain(reason));
      setValue(null);
      await onFail().catch(() => undefined);
    }
    setBusy(false);
  };
  const others = options.filter((item) => item.id !== slot?.id);
  return (
    <section className="w-full">
      <h2 className="mb-3 text-3xl">{t('pick')}</h2>
      {slot ? <p className="nums text-2xl font-semibold">{dates.hours(slot)}</p> : <p className="text-lg">{t('noSlot')}</p>}
      {others.length > 0 && !open && <Button variant="quiet" className="px-0 print:hidden" onClick={() => setOpen(true)}>{t('change')}</Button>}
      {open && (others.length > 0 || !slot) && (
        <div className="mt-4 grid gap-4 print:hidden">
          {slot && <p>{t('changeText')}</p>}
          <SlotPicker options={others} need={need} value={value} error={error} onChange={(id) => { setValue(id); setError(undefined); }} />
          {failure && <Notice tone="bad">{failure}</Notice>}
          {others.length > 0 && <div className="flex flex-wrap gap-3"><Button loading={busy} onClick={() => void save()}>{t('save')}</Button>{slot && <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{close('close')}</Button>}</div>}
        </div>
      )}
    </section>
  );
}
