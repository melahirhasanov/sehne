'use client';

import { type AdminGuest, type AdminGuestRow, EMPTY_TEXT, type GuestInput, guestInputSchema, type GuestPrivate, guestPrivateSchema, type Locale, LOCALES, type MediaRow, type Paged } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { Field, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';
import { BackLink, Rows, SaveBar } from './form-parts';
import { ImagePicker, saveAlt } from './image-picker';

export function Guests() {
  const t = useTranslations('adminGuests');
  const [{ q, page }, setQuery] = useState({ q: '', page: 1 });
  const guests = useQuery({ queryKey: ['guests', q, page], queryFn: () => api<Paged<AdminGuestRow>>(`/admin/guests?${new URLSearchParams({ q, page: String(page) })}`), placeholderData: keepPreviousData });
  return (
    <>
      <PageHead title={t('list')}><Button asChild><Link href="/admin/qonaqlar/yeni">{t('create')}</Link></Button></PageHead>
      <Field className="mb-6 max-w-md" label={t('search')} type="search" value={q} onChange={(event) => setQuery({ q: event.target.value, page: 1 })} />
      <Loadable query={guests}>
        {(data) => !data.items.length ? <Empty title={q ? t('notFound') : t('empty')} text={q ? t('notFoundText') : t('emptyText')} /> : (
          <>
            <Table label={t('list')} head={[t('name'), t('role'), t('events'), t('onSite')]}>
              {data.items.map((row) => (
                <tr key={row.id} className="border-b border-line">
                  <th scope="row" className="pr-4"><Link href={`/admin/qonaqlar/${row.id}`} className="inline-flex min-h-12 items-center font-semibold hover:underline">{row.name}</Link></th>
                  <td className="pr-4">{row.role}</td><td className="pr-4">{row.events}</td><td>{row.visible ? t('yes') : <span className="text-muted">{t('no')}</span>}</td>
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

function Private({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['guest-private', id], queryFn: () => api<GuestPrivate>(`/admin/guests/${id}/private`), refetchOnWindowFocus: false });
  return <Loadable query={query}>{(data) => <PrivateForm id={id} data={data} />}</Loadable>;
}

function PrivateForm({ id, data }: { id: string; data: GuestPrivate }) {
  const t = useTranslations('adminGuests');
  const [done, setDone] = useState(false);
  const draft = useDraft({ ...data, fee: data.fee === null ? '' : String(data.fee / 100) });
  const { value, set, errors } = draft;
  const save = async () => {
    const amount = value.fee.trim().replace(',', '.');
    if (amount && !/^\d{1,8}(\.\d{1,2})?$/.test(amount)) return setFeeError(true);
    setFeeError(false);
    const body = guestPrivateSchema.parse({ contract: value.contract.slice(0, 3000), technical: value.technical.slice(0, 3000), fee: amount ? Math.round(Number(amount) * 100) : null });
    setDone(await draft.submit(guestPrivateSchema.omit({ fee: true }), () => api(`/admin/guests/${id}/private`, { method: 'PUT', body })));
  };
  const [feeError, setFeeError] = useState(false);
  return (
    <div className="grid gap-5">
      <TextField label={t('contract')} maxLength={3000} value={value.contract} error={errors.contract} onChange={(event) => set({ contract: event.target.value })} />
      <Field className="max-w-xs" label={t('fee')} inputMode="decimal" value={value.fee} error={feeError ? t('feeError') : undefined} onChange={(event) => set({ fee: event.target.value })} />
      <TextField label={t('technical')} maxLength={3000} value={value.technical} error={errors.technical} onChange={(event) => set({ technical: event.target.value })} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      {done && !draft.dirty && <Notice tone="good">{t('privateSaved')}</Notice>}
      <Button variant="secondary" className="justify-self-start" loading={draft.busy} disabled={!draft.dirty} onClick={() => void save()}>{t('savePrivate')}</Button>
    </div>
  );
}

const NEW: AdminGuest = { id: '', events: 0, photo: null, guest: { name: EMPTY_TEXT, role: EMPTY_TEXT, bio: EMPTY_TEXT, links: [], visible: true, photoId: null, slug: '' } };

function Editor({ data, reload }: { data: AdminGuest; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminGuests');
  const me = useCurrentUser();
  const router = useRouter();
  const queries = useQueryClient();
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const draft = useDraft<GuestInput & { photo: MediaRow | null }>({ ...data.guest, slug: data.guest.slug || undefined, photo: data.photo });
  const { value, set, errors } = draft;
  const text = { lang, errors };
  const refresh = () => Promise.all([queries.invalidateQueries({ queryKey: ['guests'] }), queries.invalidateQueries({ queryKey: ['event-options'] })]);
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(guestInputSchema, async (guest) => {
      const body = { ...guest, photoId: value.photo?.id ?? null };
      await saveAlt(value.photo, data.photo);
      if (data.id) {
        await api(`/admin/guests/${data.id}`, { method: 'PUT', body });
        await Promise.all([reload(), refresh()]);
        setDone(t('saved'));
      } else {
        const { id } = await api<{ id: string }>('/admin/guests', { method: 'POST', body });
        await refresh();
        router.replace(`/admin/qonaqlar/${id}`);
      }
    });
    if (!ok) focusFirstError();
  };
  const remove = async () => {
    await api(`/admin/guests/${data.id}`, { method: 'DELETE' });
    await refresh();
    router.push('/admin/qonaqlar');
  };
  return (
    <>
      <PageHead title={data.guest.name.az || t('create')}>{data.id && data.guest.visible && <Button asChild variant="secondary"><a href={`/qonaqlar/${data.guest.slug}`} target="_blank" rel="noreferrer">{t('view')}<ExternalLink aria-hidden className="size-5" /></a></Button>}</PageHead>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !value.name[locale] || !value.bio[locale])} /></div>
      <Section title={t('profile')}>
        <div className="grid gap-5">
          <LocalizedField {...text} label={t('name')} name="name" value={value.name} onChange={(name) => set({ name })} />
          <LocalizedField {...text} label={t('role')} name="role" hint={t('roleHint')} value={value.role} onChange={(role) => set({ role })} />
          <LocalizedField {...text} multiline label={t('bio')} name="bio" value={value.bio} onChange={(bio) => set({ bio })} />
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={value.visible} onChange={(event) => set({ visible: event.target.checked })} />{t('visible')}</label>
        </div>
      </Section>
      <Section title={t('photo')}><ImagePicker label={t('photoPick')} hint={t('photoHint')} lang={lang} value={value.photo} onChange={(photo) => set({ photo })} /></Section>
      <Section title={t('links')} text={t('linksText')}>
        <Rows movable items={value.links} onChange={(links) => set({ links })} empty={t('noLinks')} add={t('addLink')} name={(item, index) => item.label || t('linkNumber', { number: index + 1 })} create={() => ({ label: '', url: '' })}>
          {(item, update, index) => <div className="grid gap-4 sm:grid-cols-2"><Field label={t('linkLabel')} value={item.label} error={errors[`links.${index}.label`]} onChange={(event) => update({ label: event.target.value })} /><Field label={t('linkUrl')} type="url" inputMode="url" value={item.url} error={errors[`links.${index}.url`]} onChange={(event) => update({ url: event.target.value })} /></div>}
        </Rows>
      </Section>
      {data.id && me.permissions.includes('guest.private') && <Section title={t('private')} text={t('privateText')}><Private id={data.id} /></Section>}
      {data.id && <Section title={t('delete')} text={data.events ? t('deleteBusy', { count: data.events }) : undefined}>{data.events === 0 && <Confirm label={t('delete')} title={t('deleteTitle')} text={t('deleteText')} action={remove} />}</Section>}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}

export function GuestEditor({ id }: { id: string }) {
  const t = useTranslations('adminGuests');
  const query = useQuery({ queryKey: ['guest', id], queryFn: () => api<AdminGuest>(`/admin/guests/${id}`), enabled: id !== 'yeni', refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  return <><BackLink href="/admin/qonaqlar">{t('list')}</BackLink>{id === 'yeni' ? <Editor data={NEW} reload={async () => {}} /> : <Loadable query={query}>{(data) => <Editor key={data.id} data={data} reload={query.refetch} />}</Loadable>}</>;
}
