'use client';

import { type AdminSigning, type SigningInput, signingInputSchema, type SigningSlotInput, splitSlots } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { BackLink, Rows, SaveBar } from './form-parts';

const STEPS = [10, 15, 20, 30, 45, 60];
const overlaps = (a: SigningSlotInput, b: SigningSlotInput) => Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);

function Splitter({ data, slots, onChange }: { data: AdminSigning; slots: SigningSlotInput[]; onChange: (slots: SigningSlotInput[]) => void }) {
  const t = useTranslations('adminSigning');
  const [from, setFrom] = useState(toBakuInput(data.startsAt));
  const [to, setTo] = useState(toBakuInput(data.endsAt));
  const [step, setStep] = useState(30);
  const [capacity, setCapacity] = useState('20');
  const [nothing, setNothing] = useState(false);
  const make = () => {
    // Yazılan olan vaxt silinmir, yenisi onun üstünə düşmür.
    const kept = slots.filter((slot) => slot.id && data.taken[slot.id]);
    const fresh = splitSlots(fromBakuInput(from) ?? '', fromBakuInput(to) ?? '', step, Math.max(1, Number(capacity) || 1)).filter((slot) => !kept.some((other) => overlaps(slot, other)));
    setNothing(!fresh.length);
    if (fresh.length) onChange([...kept, ...fresh].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)));
  };
  return (
    <div className="grid justify-items-start gap-4">
      <div className="grid w-full gap-4 sm:grid-cols-2">
        <Field label={t('from')} type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
        <Field label={t('to')} type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} />
        <SelectField label={t('step')} value={step} onChange={(event) => setStep(Number(event.target.value))}>{STEPS.map((count) => <option key={count} value={count}>{t('minutes', { count })}</option>)}</SelectField>
        <Field label={t('capacity')} inputMode="numeric" maxLength={3} value={capacity} onChange={(event) => setCapacity(event.target.value.replace(/\D/g, ''))} />
      </div>
      <Button variant="secondary" onClick={make}>{t('make')}</Button>
      {nothing && <Notice tone="bad">{t('nothing')}</Notice>}
    </div>
  );
}

function Editor({ id, data, reload, done, setDone }: { id: string; data: AdminSigning; reload: () => Promise<unknown>; done: string | null; setDone: (done: string | null) => void }) {
  const t = useTranslations('adminSigning');
  const me = useCurrentUser();
  const { dateTime } = useLabels();
  const draft = useDraft<SigningInput>({ arrivedOnly: data.arrivedOnly, slots: data.slots });
  const { value, set, errors } = draft;
  const total = value.slots.reduce((sum, slot) => sum + (slot.capacity || 0), 0);
  const used = Object.values(data.taken).some((count) => count > 0);
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(signingInputSchema, async (body) => {
      await api(`/admin/events/${id}/signing`, { method: 'PUT', body });
      setDone(t('saved'));
      await reload();
    });
    if (!ok) focusFirstError();
  };
  const remove = async () => {
    await api(`/admin/events/${id}/signing`, { method: 'DELETE' });
    setDone(t('removed'));
    await reload();
  };
  return (
    <>
      {data.enabled && (
        <div className="mb-8 flex flex-wrap gap-3">
          {me.permissions.includes('signing.run') && <Button asChild variant="secondary"><Link href={`/admin/imza/${id}`}>{t('panel')}</Link></Button>}
          <Button asChild variant="secondary"><a href={`/tedbirler/${data.slug}/ekran`} target="_blank" rel="noreferrer">{t('screen')}<ExternalLink aria-hidden className="size-5" /></a></Button>
          {!used && <Confirm label={t('off')} title={t('offTitle')} text={t('offText')} action={remove} />}
        </div>
      )}
      {data.enabled && data.withoutSlot > 0 && <Notice className="mb-8">{t('without', { count: data.withoutSlot })}</Notice>}
      <Section title={t('split')} text={t('splitText')}><Splitter data={data} slots={value.slots} onChange={(slots) => set({ slots })} /></Section>
      <Section title={t('slots')} text={t('slotsText', { time: `${dateTime(data.startsAt!)} – ${dateTime(data.endsAt!)}` })}>
        {data.places > 0 && total > 0 && total < data.places && <Notice className="mb-5">{t('places', { total, places: data.places })}</Notice>}
        {errors.slots && <Notice tone="bad" className="mb-5">{errors.slots}</Notice>}
        <Rows<SigningSlotInput> items={value.slots} onChange={(slots) => set({ slots })} empty={t('noSlots')} add={t('add')} name={(_, index) => t('slotName', { number: index + 1 })} create={() => ({ startsAt: value.slots.at(-1)?.endsAt ?? data.startsAt!, endsAt: '', capacity: value.slots.at(-1)?.capacity ?? 20 })}>
          {(slot, update, index) => {
            const taken = slot.id ? (data.taken[slot.id] ?? 0) : 0;
            const at = `slots.${index}`;
            return (
              <>
                <div className="grid gap-4 md:grid-cols-[1fr_1fr_8rem]">
                  <Field label={t('from')} type="datetime-local" disabled={taken > 0} value={toBakuInput(slot.startsAt)} error={errors[`${at}.startsAt`]} onChange={(event) => update({ startsAt: fromBakuInput(event.target.value) ?? '' })} />
                  <Field label={t('to')} type="datetime-local" disabled={taken > 0} value={toBakuInput(slot.endsAt || null)} error={errors[`${at}.endsAt`]} onChange={(event) => update({ endsAt: fromBakuInput(event.target.value) ?? '' })} />
                  <Field label={t('capacity')} type="number" inputMode="numeric" min={Math.max(1, taken)} value={Number.isFinite(slot.capacity) ? slot.capacity : ''} error={errors[`${at}.capacity`]} onChange={(event) => update({ capacity: event.target.value === '' ? Number.NaN : Number(event.target.value) })} />
                </div>
                {taken > 0 && <p className="text-muted">{t('taken', { count: taken })}</p>}
              </>
            );
          }}
        </Rows>
      </Section>
      <Section title={t('rules')} text={t('arrivedText')}><Check checked={value.arrivedOnly} onChange={(event) => set({ arrivedOnly: event.target.checked })}>{t('arrivedOnly')}</Check></Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}

export function SigningEditor({ id }: { id: string }) {
  const t = useTranslations('adminSigning');
  const [done, setDone] = useState<string | null>(null);
  const signing = useQuery({ queryKey: ['signing', id], queryFn: () => api<AdminSigning>(`/admin/events/${id}/signing`), refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  return (
    <Loadable query={signing}>
      {(data) => (
        <>
          <BackLink href={`/admin/tedbirler/${id}`}>{data.title}</BackLink>
          <PageHead title={t('title', { name: data.title })} text={t('intro')}><Button asChild variant="quiet"><Link href={`/admin/tedbirler/${id}/biletler`}>{t('sales')}</Link></Button></PageHead>
          {!data.startsAt || !data.endsAt ? <Notice>{t('noDate')}</Notice> : <Editor key={data.slots.map((slot) => slot.id).join()} id={id} data={data} reload={signing.refetch} done={done} setDone={setDone} />}
        </>
      )}
    </Loadable>
  );
}
