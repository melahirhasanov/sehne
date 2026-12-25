'use client';

import { type AdminType, type AdminVenue, EMPTY_TEXT, type Locale, LOCALES, type Localized, type Paged, typeInputSchema, type VenueInput, venueInputSchema } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Confirm, Modal } from '../ui/confirm';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';
import { BackLink, Rows, SaveBar } from './form-parts';

export function Venues() {
  const t = useTranslations('adminVenues');
  const [{ q, page }, setQuery] = useState({ q: '', page: 1 });
  const venues = useQuery({ queryKey: ['venues', q, page], queryFn: () => api<Paged<AdminVenue>>(`/admin/venues?${new URLSearchParams({ q, page: String(page) })}`), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title={t('list')}><Button asChild><Link href="/admin/mekanlar/yeni">{t('create')}</Link></Button></PageHead>
      <Field className="mb-6 max-w-md" label={t('search')} type="search" value={q} onChange={(event) => setQuery({ q: event.target.value, page: 1 })} />
      <Loadable query={venues}>
        {(data) => !data.items.length ? <Empty title={q ? t('notFound') : t('empty')} text={q ? t('notFoundText') : t('emptyText')} /> : (
          <>
            <Table label={t('list')} head={[t('name'), t('address'), t('halls'), t('events')]}>
              {data.items.map((row) => (
                <tr key={row.id} className="border-b border-line">
                  <th scope="row" className="pr-4"><Link href={`/admin/mekanlar/${row.id}`} className="inline-flex min-h-12 items-center font-semibold hover:underline">{row.name.az}</Link></th>
                  <td className="pr-4">{row.address.az}</td><td className="pr-4">{row.halls.map((hall) => `${hall.name.az} (${hall.capacity})`).join(', ')}</td><td>{row.events}</td>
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

const NEW: AdminVenue = { id: '', events: 0, name: EMPTY_TEXT, address: EMPTY_TEXT, lat: null, lng: null, halls: [] };

function Editor({ data, reload }: { data: AdminVenue; reload: () => Promise<{ data?: AdminVenue }> }) {
  const t = useTranslations('adminVenues');
  const router = useRouter();
  const queries = useQueryClient();
  const [lang, setLang] = useState<Locale>('az');
  const { id, events, ...initial } = data;
  const draft = useDraft<VenueInput>(initial);
  const { value, set, errors } = draft;
  const text = { lang, errors };
  const refresh = () => Promise.all([queries.invalidateQueries({ queryKey: ['venues'] }), queries.invalidateQueries({ queryKey: ['event-options'] })]);
  const save = async () => {
    const ok = await draft.submit(venueInputSchema, async (body) => {
      if (id) {
        await api(`/admin/venues/${id}`, { method: 'PUT', body });
        await Promise.all([reload(), refresh()]);
      } else {
        const created = await api<{ id: string }>('/admin/venues', { method: 'POST', body });
        await refresh();
        router.replace(`/admin/mekanlar/${created.id}`);
      }
    });
    if (!ok) focusFirstError();
  };
  const remove = async () => {
    await api(`/admin/venues/${id}`, { method: 'DELETE' });
    await refresh();
    router.push('/admin/mekanlar');
  };
  const coordinate = (key: 'lat' | 'lng') => <Field label={t(key)} type="number" step="any" inputMode="decimal" value={value[key] ?? ''} error={errors[key]} onChange={(event) => set({ [key]: event.target.value === '' ? null : Number(event.target.value) })} />;
  return (
    <>
      <PageHead title={data.name.az || t('create')} />
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !value.name[locale] || !value.address[locale])} /></div>
      <Section title={t('place')} text={t('placeText')}>
        <div className="grid gap-5">
          <LocalizedField {...text} label={t('name')} name="name" value={value.name} onChange={(name) => set({ name })} />
          <LocalizedField {...text} label={t('address')} name="address" value={value.address} onChange={(address) => set({ address })} />
          <div className="grid gap-5 sm:grid-cols-2">{coordinate('lat')}{coordinate('lng')}</div>
        </div>
      </Section>
      <Section title={t('halls')} text={t('hallsText')}>
        <Rows movable items={value.halls} onChange={(halls) => set({ halls })} empty={t('noHalls')} add={t('addHall')} name={(item, index) => item.name.az || t('hallNumber', { number: index + 1 })} create={() => ({ name: EMPTY_TEXT, capacity: 100 })}>
          {(item, update, index) => <div className="grid gap-4 sm:grid-cols-[1fr_10rem]"><LocalizedField {...text} label={t('hallName')} name={`halls.${index}.name`} value={item.name} onChange={(name) => update({ name })} /><Field label={t('capacity')} type="number" inputMode="numeric" min={1} value={item.capacity || ''} error={errors[`halls.${index}.capacity`]} onChange={(event) => update({ capacity: Number(event.target.value) })} /></div>}
        </Rows>
      </Section>
      {id && <Section title={t('delete')} text={events ? t('deleteBusy', { count: events }) : undefined}>{events === 0 && <Confirm label={t('delete')} title={t('deleteTitle')} text={t('deleteText')} action={remove} />}</Section>}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={id ? t('savedState') : null} onSave={() => void save()} />
    </>
  );
}

export function VenueEditor({ id }: { id: string }) {
  const t = useTranslations('adminVenues');
  const query = useQuery({ queryKey: ['venue', id], queryFn: () => api<AdminVenue>(`/admin/venues/${id}`), enabled: id !== 'yeni', refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  // Yeni zallar serverdən id alandan sonra forma təzələnir ki, ikinci saxlama onları təkrar yaratmasın.
  return <><BackLink href="/admin/mekanlar">{t('list')}</BackLink>{id === 'yeni' ? <Editor data={NEW} reload={async () => ({})} /> : <Loadable query={query}>{(data) => <Editor key={data.halls.map((hall) => hall.id).join()} data={data} reload={query.refetch} />}</Loadable>}</>;
}

function TypeDialog({ type }: { type?: AdminType }) {
  const t = useTranslations('adminTypes');
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Locale>('az');
  const draft = useDraft<{ name: Localized }>({ name: type?.name ?? EMPTY_TEXT });
  const save = async () => {
    const ok = await draft.submit(typeInputSchema, (body) => api(type ? `/admin/event-types/${type.id}` : '/admin/event-types', { method: type ? 'PUT' : 'POST', body }));
    if (!ok) return;
    await Promise.all([queries.invalidateQueries({ queryKey: ['types'] }), queries.invalidateQueries({ queryKey: ['event-options'] })]);
    if (!type) draft.set({ name: EMPTY_TEXT });
    setOpen(false);
  };
  return (
    <Modal trigger={type ? <Button variant="quiet" aria-label={t('editNamed', { name: type.name.az })}>{t('edit')}</Button> : <Button>{t('create')}</Button>} title={type ? t('editTitle') : t('create')} text={t('dialogText')} open={open} onOpenChange={setOpen}>
      <LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !draft.value.name[locale])} />
      <LocalizedField label={t('name')} name="name" lang={lang} value={draft.value.name} errors={draft.errors} onChange={(name) => draft.set({ name })} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void save()}>{t('save')}</Button>
    </Modal>
  );
}

export function Types() {
  const t = useTranslations('adminTypes');
  const queries = useQueryClient();
  const types = useQuery({ queryKey: ['types'], queryFn: () => api<AdminType[]>('/admin/event-types') });
  const remove = async (id: string) => {
    await api(`/admin/event-types/${id}`, { method: 'DELETE' });
    await Promise.all([queries.invalidateQueries({ queryKey: ['types'] }), queries.invalidateQueries({ queryKey: ['event-options'] })]);
  };
  return (
    <>
      <PageHead title={t('list')} text={t('text')}><TypeDialog /></PageHead>
      <Loadable query={types}>
        {(rows) => !rows.length ? <Empty title={t('empty')} text={t('emptyText')} /> : (
          <Table label={t('list')} head={[t('name'), t('translations'), t('events'), t('actions')]}>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line">
                <th scope="row" className="py-2 pr-4 font-semibold">{row.name.az}</th><td className="pr-4">{[row.name.ru, row.name.en].filter(Boolean).join(', ')}</td><td className="pr-4">{row.events}</td>
                <td className="py-2"><div className="flex flex-wrap gap-2"><TypeDialog key={JSON.stringify(row.name)} type={row} />{row.events === 0 && <Confirm label={t('delete')} title={t('deleteTitle', { name: row.name.az })} text={t('deleteText')} action={() => remove(row.id)} />}</div></td>
              </tr>
            ))}
          </Table>
        )}
      </Loadable>
    </>
  );
}
