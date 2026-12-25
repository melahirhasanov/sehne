'use client';

import { type AdminEventRow, type AdminPromo, DISCOUNT_KINDS, type DiscountKind, formatAzn, type Paged, type PromoInput, promoInputSchema } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { useNow } from '@/lib/use-now';
import { PageHead } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Choice } from '../ui/choice';
import { Confirm, Modal } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { MoneyField } from '../ui/money-field';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';

const NEW: PromoInput = { code: '', eventId: null, kind: 'PERCENT', value: 10, maxUses: null, endsAt: null, active: true };

function PromoDialog({ promo }: { promo?: AdminPromo }) {
  const t = useTranslations('adminPromos');
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const draft = useDraft<PromoInput>(promo ? { code: promo.code, eventId: promo.eventId, kind: promo.kind, value: promo.value, maxUses: promo.maxUses, endsAt: promo.endsAt, active: promo.active } : NEW);
  const { value, set, errors } = draft;
  const events = useQuery({ queryKey: ['events', 'promo'], queryFn: () => api<Paged<AdminEventRow>>('/admin/events?state=published'), enabled: open });
  // Keçmiş və ya ikinci səhifədəki tədbirin kodu redaktədə öz tədbirini itirməsin.
  const options = [...(promo?.eventId && !events.data?.items.some((item) => item.id === promo.eventId) ? [{ id: promo.eventId, title: promo.event ?? '' }] : []), ...(events.data?.items ?? [])];
  const save = async () => {
    if (!(await draft.submit(promoInputSchema, (body) => api(promo ? `/admin/promos/${promo.id}` : '/admin/promos', { method: promo ? 'PUT' : 'POST', body })))) return;
    if (!promo) draft.set(NEW);
    setOpen(false);
    await queries.invalidateQueries({ queryKey: ['promos'] });
  };
  return (
    <Modal trigger={promo ? <Button variant="quiet" aria-label={t('editNamed', { code: promo.code })}>{t('edit')}</Button> : <Button>{t('create')}</Button>} title={promo ? promo.code : t('create')} text={t('dialogText')} open={open} onOpenChange={setOpen}>
      <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <Field label={t('code')} hint={t('codeHint')} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={value.code} error={errors.code} onChange={(event) => set({ code: event.target.value.toUpperCase() })} />
        <Choice<DiscountKind> legend={t('kind')} name="promo-kind" value={value.kind} onChange={(kind) => set({ kind, value: kind === 'PERCENT' ? 10 : 500 })} options={DISCOUNT_KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))} />
        {value.kind === 'PERCENT' ? <Field label={t('percent')} type="number" inputMode="numeric" min={1} max={100} value={Number.isFinite(value.value) ? value.value : ''} error={errors.value} onChange={(event) => set({ value: event.target.value === '' ? Number.NaN : Number(event.target.value) })} /> : <MoneyField label={t('amount')} value={value.value} error={errors.value} onChange={(next) => set({ value: next })} />}
        <SelectField label={t('event')} value={value.eventId ?? ''} error={errors.eventId} onChange={(event) => set({ eventId: event.target.value || null })}><option value="">{t('allEvents')}</option>{options.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}</SelectField>
        <Field label={t('maxUses')} type="number" inputMode="numeric" min={1} hint={t('noLimit')} value={value.maxUses ?? ''} error={errors.maxUses} onChange={(event) => set({ maxUses: event.target.value === '' ? null : Number(event.target.value) })} />
        <Field label={t('endsAt')} type="datetime-local" hint={t('noEnd')} value={toBakuInput(value.endsAt)} error={errors.endsAt} onChange={(event) => set({ endsAt: fromBakuInput(event.target.value) })} />
        <Check checked={value.active} onChange={(event) => set({ active: event.target.checked })}>{t('active')}</Check>
        {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
        <Button type="submit" loading={draft.busy}>{t('save')}</Button>
      </form>
    </Modal>
  );
}

export function Promos() {
  const t = useTranslations('adminPromos');
  const { dateTime } = useLabels();
  const queries = useQueryClient();
  const now = useNow();
  const [{ q, page }, setQuery] = useState({ q: '', page: 1 });
  const promos = useQuery({ queryKey: ['promos', q, page], queryFn: () => api<Paged<AdminPromo>>(`/admin/promos?${new URLSearchParams({ q, page: String(page) })}`), placeholderData: keepPreviousData });
  const remove = async (id: string) => {
    await api(`/admin/promos/${id}`, { method: 'DELETE' });
    await queries.invalidateQueries({ queryKey: ['promos'] });
  };
  const over = (promo: AdminPromo) => promo.endsAt !== null && now !== null && Date.parse(promo.endsAt) / 1000 <= now;
  return (
    <>
      <PageHead title={t('list')} text={t('text')}><PromoDialog /></PageHead>
      <Field className="mb-6 max-w-md" label={t('search')} type="search" value={q} onChange={(event) => setQuery({ q: event.target.value, page: 1 })} />
      <Loadable query={promos}>
        {(data) => !data.items.length ? <Empty title={q ? t('notFound') : t('empty')} text={q ? t('notFoundText') : t('emptyText')} /> : (
          <>
            <Table label={t('list')} head={[t('code'), t('discount'), t('event'), t('uses'), t('state'), t('actions')]} className="min-w-[52rem]">
              {data.items.map((row) => (
                <tr key={row.id} className="border-b border-line">
                  <th scope="row" className="py-2 pr-4 text-lg font-semibold">{row.code}</th><td className="pr-4">{row.kind === 'PERCENT' ? `${row.value}%` : formatAzn(row.value)}</td><td className="pr-4">{row.event ?? t('allEvents')}</td>
                  <td className="pr-4">{row.used}{row.maxUses !== null && ` / ${row.maxUses}`}</td>
                  <td className="pr-4">{!row.active ? t('inactive') : over(row) ? t('over') : t('active')}{row.endsAt && <span className="block text-sm text-muted">{dateTime(row.endsAt)}</span>}</td>
                  <td className="py-2"><div className="flex flex-wrap gap-2"><PromoDialog key={JSON.stringify(row)} promo={row} />{row.used === 0 && <Confirm label={t('delete')} title={t('deleteTitle', { code: row.code })} text={t('deleteText')} action={() => remove(row.id)} />}</div></td>
                </tr>
              ))}
            </Table>
            <Pager data={data} onPage={(next) => setQuery({ q, page: next })} />
          </>
        )}
      </Loadable>
    </>
  );
}
