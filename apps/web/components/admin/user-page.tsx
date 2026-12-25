'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { areasOf, type Paged, type PersonRef, type Role, updateUserSchema, type UserDetail, type UserRow } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, download } from '@/lib/api';
import { messageOf, showErrors } from '@/lib/form';
import { destination } from '@/lib/session';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Confirm, Modal } from '../ui/confirm';
import { Field } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { AuditTable } from './audit';
import { RolePicker } from './role-picker';
import { Status } from './status';

type Save = (path: string, method: 'POST' | 'PUT' | 'PATCH', body: unknown, done: string) => Promise<void>;

function Rename({ user, save }: { user: UserDetail; save: Save }) {
  const t = useTranslations('admin');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting, isDirty } } = useForm({ resolver: zodResolver(updateUserSchema), values: { name: user.name } });
  const submit = handleSubmit((values) => save('', 'PATCH', values, t('saved')).catch((error: unknown) => showErrors(error, setError, ['name'])));
  return (
    <form noValidate className="grid max-w-md gap-4" onSubmit={(event) => void submit(event)}>
      <Field label={t('name')} autoComplete="off" error={errors.name?.message} {...register('name')} />
      {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
      <Button type="submit" variant="secondary" className="justify-self-start" disabled={!isDirty} loading={isSubmitting}>{t('save')}</Button>
    </form>
  );
}

function Roles({ user, save }: { user: UserDetail; save: Save }) {
  const t = useTranslations('admin');
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const changed = roles.length !== user.roles.length || roles.some((item) => !user.roles.includes(item));
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    await save('/roles', 'PUT', { roles }, t('rolesSaved')).catch((reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return (
    <div className="grid justify-items-start gap-4">
      <RolePicker value={roles} onChange={setRoles} error={roles.length ? error : t('oneRole')} />
      <Button variant="secondary" disabled={!changed || !roles.length} loading={busy} onClick={() => void submit()}>{t('save')}</Button>
    </div>
  );
}

function Children({ user, save }: { user: UserDetail; save: Save }) {
  const t = useTranslations('admin');
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const found = useQuery({ queryKey: ['users', 'students', q], queryFn: () => api<Paged<UserRow>>(`/admin/users?role=STUDENT&q=${encodeURIComponent(q)}`), enabled: q.trim().length > 1 });
  const set = (children: PersonRef[]) => {
    setError(null);
    void save('/children', 'PUT', { studentIds: children.map((child) => child.id) }, t('childrenSaved')).catch((reason: unknown) => setError(messageOf(reason)));
  };
  const options = found.data?.items.filter((item) => !user.children.some((child) => child.id === item.id)).slice(0, 6);
  const row = 'flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-line';
  return (
    <div className="grid max-w-xl gap-5">
      {user.children.length ? <ul className="border-t border-line">{user.children.map((child) => <li key={child.id} className={row}><Link href={`/admin/istifadeciler/${child.id}`} className="font-medium hover:underline">{child.name}</Link><Button variant="quiet" aria-label={t('removeChild', { name: child.name })} onClick={() => set(user.children.filter((item) => item.id !== child.id))}>{t('remove')}</Button></li>)}</ul> : <p className="text-muted">{t('noChildren')}</p>}
      <Field label={t('findStudent')} type="search" value={q} onChange={(event) => setQ(event.target.value)} />
      {options && (options.length ? <ul className="border-t border-line">{options.map((item) => <li key={item.id} className={row}><span>{item.name} <span className="text-muted">{item.email}</span></span><Button variant="quiet" aria-label={t('addChild', { name: item.name })} onClick={() => { set([...user.children, item]); setQ(''); }}>{t('add')}</Button></li>)}</ul> : <p role="status" className="text-muted">{t('nobody')}</p>)}
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

/** Geri qayıtmır: hesabın e-poçtu yazılmadan silinmir. */
function Erase({ user, onDone }: { user: UserDetail; onDone: () => void }) {
  const t = useTranslations('admin');
  const common = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    await api(`/admin/users/${user.id}/erase`, { method: 'POST', body: { email } }).then(onDone, (reason: unknown) => setError(messageOf(reason)));
    setBusy(false);
  };
  return (
    <Modal trigger={<Button variant="secondary">{t('erase')}</Button>} title={t('eraseTitle', { name: user.name })} text={t('eraseText')} open={open} onOpenChange={(next) => { setOpen(next); setEmail(''); setError(undefined); }}>
      <form noValidate className="grid gap-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Field label={t('eraseEmail', { email: user.email })} type="email" autoComplete="off" value={email} error={error} onChange={(event) => setEmail(event.target.value)} />
        <div className="flex flex-wrap gap-3"><Button type="submit" loading={busy} disabled={email.trim().toLowerCase() !== user.email}>{t('erase')}</Button><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{common('cancel')}</Button></div>
      </form>
    </Modal>
  );
}

export function UserPage({ id }: { id: string }) {
  const t = useTranslations('admin');
  const me = useCurrentUser();
  const { role, dateTime } = useLabels();
  const router = useRouter();
  const queries = useQueryClient();
  const [dataError, setDataError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['user', id], queryFn: () => api<UserDetail>(`/admin/users/${id}`) });
  const can = (permission: (typeof me.permissions)[number]) => me.permissions.includes(permission);
  const save: Save = async (path, method, body, message) => {
    setDone(null);
    await api(`/admin/users/${id}${path}`, { method, body });
    await Promise.all([['user', id], ['users'], ['overview'], ['audit']].map((queryKey) => queries.invalidateQueries({ queryKey })));
    setDone(message);
  };
  return (
    <>
      <Link href="/admin/istifadeciler" className="mb-4 inline-flex min-h-11 items-center gap-2 font-medium hover:underline"><ArrowLeft aria-hidden className="size-5" />{t('users')}</Link>
      <Loadable query={query}>
        {(user) => {
          const viewable = can('user.view_as') && user.status !== 'blocked' && !areasOf(user.roles).includes('admin');
          return (
          <>
            <PageHead title={user.name} text={user.email}><Status value={user.status} /></PageHead>
            {done && <Notice tone="good" className="mb-6">{done}</Notice>}
            <Section title={t('info')}>
              <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[12rem_1fr]">
                {([[t('roles'), user.roles.map(role).join(', ')], [t('createdAt'), dateTime(user.createdAt)], [t('lastLogin'), user.lastLoginAt ? dateTime(user.lastLoginAt) : t('never')], [t('mfa'), user.mfaEnabled ? t('on') : t('off')], [t('devices'), user.activeSessions], ...(user.parents.length ? [[t('parents'), user.parents.map((item) => item.name).join(', ')]] : [])] as const).map(([name, value]) => (
                  <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="nums font-medium">{value}</dd></div>
                ))}
              </dl>
              {!user.manageable && <p className="mt-5 text-muted">{user.id === me.id ? t('self') : t('notManageable')}</p>}
            </Section>
            {user.manageable && can('user.update') && <Section title={t('name')}><Rename user={user} save={save} /></Section>}
            {user.manageable && can('user.roles') && <Section title={t('roles')} text={t('rolesText')}><Roles key={user.roles.join()} user={user} save={save} /></Section>}
            {user.manageable && can('user.update') && user.roles.includes('PARENT') && <Section title={t('children')} text={t('childrenText')}><Children user={user} save={save} /></Section>}
            {user.manageable && (can('user.sessions') || can('user.block') || viewable) && (
              <Section title={t('access')}>
                <div className="flex flex-wrap gap-3">
                  {viewable && <Confirm label={t('viewAs')} title={t('viewAsTitle', { name: user.name })} text={t('viewAsText')} action={async () => { await api(`/admin/users/${id}/view-as`, { method: 'POST' }); queries.clear(); window.location.assign(destination(areasOf(user.roles))); }} />}
                  {can('user.sessions') && user.status !== 'blocked' && (
                    <>
                      <Confirm label={user.status === 'invited' ? t('inviteAgain') : t('resetLink')} title={t('linkTitle')} text={t('linkText', { email: user.email })} action={() => save('/link', 'POST', undefined, t('linkSent'))} />
                      {user.activeSessions > 0 && <Confirm label={t('revoke')} title={t('revokeTitle')} text={t('revokeText')} action={() => save('/sessions/revoke', 'POST', undefined, t('revoked'))} />}
                      {user.mfaEnabled && <Confirm label={t('mfaReset')} title={t('mfaResetTitle')} text={t('mfaResetText')} action={() => save('/mfa/reset', 'POST', undefined, t('mfaResetDone'))} />}
                    </>
                  )}
                  {can('user.block') && (user.status === 'blocked'
                    ? <Confirm label={t('unblock')} title={t('unblockTitle')} text={t('unblockText')} action={() => save('/unblock', 'POST', undefined, t('unblocked'))} />
                    : <Confirm label={t('block')} title={t('blockTitle')} text={t('blockText')} action={() => save('/block', 'POST', undefined, t('blockedDone'))} />)}
                </div>
              </Section>
            )}
            {me.roles.includes('SUPER_ADMIN') && user.id !== me.id && (
              <Section title={t('data')} text={t('dataText')}>
                <div className="grid justify-items-start gap-4">
                  {dataError && <Notice tone="bad">{dataError}</Notice>}
                  <div className="flex flex-wrap gap-3">
                    <Button variant="secondary" onClick={() => { setDataError(null); void download(`/admin/users/${id}/data.json`, 'melumat.json').catch((reason: unknown) => setDataError(messageOf(reason))); }}>{t('dataGet')}</Button>
                    {!user.roles.includes('SUPER_ADMIN') && <Erase user={user} onDone={() => { queries.removeQueries({ queryKey: ['user', id] }); void queries.invalidateQueries({ queryKey: ['users'] }); router.replace('/admin/istifadeciler'); }} />}
                  </div>
                </div>
              </Section>
            )}
            {can('audit.read') && <Section title={t('history')}><AuditTable userId={user.id} /></Section>}
          </>
          );
        }}
      </Loadable>
    </>
  );
}
