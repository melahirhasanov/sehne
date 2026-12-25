'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createUserSchema, type Paged, type Role, ROLES, USER_STATUSES, type UserRow } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { api } from '@/lib/api';
import { showErrors } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { PageHead, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Modal } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty, Table } from '../ui/table';
import { RolePicker } from './role-picker';
import { Status } from './status';
import { UserImport } from './user-import';

function CreateUser({ onCreated }: { onCreated: (message: { tone: 'good' | 'bad'; text: string }) => void }) {
  const t = useTranslations('admin');
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const { register, control, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(createUserSchema), defaultValues: { name: '', email: '', roles: ['STUDENT' as Role] } });
  const submit = handleSubmit(async (values) => {
    try {
      const { mailSent } = await api<{ id: string; mailSent: boolean }>('/admin/users', { method: 'POST', body: values });
      await Promise.all([queries.invalidateQueries({ queryKey: ['users'] }), queries.invalidateQueries({ queryKey: ['overview'] })]);
      onCreated(mailSent ? { tone: 'good', text: t('created', { email: values.email }) } : { tone: 'bad', text: t('createdNoMail') });
      setOpen(false);
      reset();
    } catch (error) {
      showErrors(error, setError, ['name', 'email', 'roles']);
    }
  });
  return (
    <Modal trigger={<Button>{t('create')}</Button>} title={t('create')} text={t('createText')} open={open} onOpenChange={setOpen}>
      <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
        <Field label={t('name')} autoComplete="off" error={errors.name?.message} {...register('name')} />
        <Field label={t('email')} type="email" autoComplete="off" error={errors.email?.message} {...register('email')} />
        <Controller control={control} name="roles" render={({ field }) => <RolePicker value={field.value} onChange={field.onChange} error={errors.roles?.message} />} />
        {errors.root && <Notice tone="bad">{errors.root.message}</Notice>}
        <Button type="submit" loading={isSubmitting}>{t('invite')}</Button>
      </form>
    </Modal>
  );
}

export function Users() {
  const t = useTranslations('admin');
  const me = useCurrentUser();
  const { role, dateTime } = useLabels();
  const router = useRouter();
  const params = useSearchParams();
  const [importing, setImporting] = useState(false);
  const queries = useQueryClient();
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const query = params.toString();
  const users = useQuery({ queryKey: ['users', query], queryFn: () => api<Paged<UserRow>>(`/admin/users?${query}`), placeholderData: keepPreviousData });
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    for (const [name, value] of Object.entries(changes)) if (value) next.set(name, value); else next.delete(name);
    router.replace(`/admin/istifadeciler?${next}`, { scroll: false });
  };
  return (
    <>
      <PageHead title={t('users')}>{me.permissions.includes('user.create') && <div className="flex flex-wrap gap-3"><CreateUser onCreated={setMessage} /><Button variant="secondary" aria-expanded={importing} onClick={() => setImporting(!importing)}>{t('import')}</Button></div>}</PageHead>
      {importing && <UserImport onDone={() => Promise.all([['users'], ['overview']].map((queryKey) => queries.invalidateQueries({ queryKey })))} />}
      {message && <Notice tone={message.tone} className="mb-6">{message.text}</Notice>}
      <form className="mb-6 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_14rem_14rem_auto]" onSubmit={(event) => { event.preventDefault(); update({ q: String(new FormData(event.currentTarget).get('q')).trim() }); }}>
        <Field key={params.get('q')} label={t('search')} name="q" type="search" defaultValue={params.get('q') ?? ''} />
        <SelectField label={t('role')} value={params.get('role') ?? ''} onChange={(event) => update({ role: event.target.value })}><option value="">{t('all')}</option>{ROLES.map((item) => <option key={item} value={item}>{role(item)}</option>)}</SelectField>
        <SelectField label={t('state')} value={params.get('status') ?? ''} onChange={(event) => update({ status: event.target.value })}><option value="">{t('all')}</option>{USER_STATUSES.map((item) => <option key={item} value={item}>{t(`status.${item}`)}</option>)}</SelectField>
        <Button type="submit" variant="secondary">{t('find')}</Button>
      </form>
      <Loadable query={users}>
        {(data) => (
          <>
            <p role="status" className="mb-2 text-muted">{t('found', { count: data.total })}</p>
            {!data.items.length ? <Empty title={t('nobody')} text={t('nobodyText')} /> : (
              <Table label={t('users')} head={[t('name'), t('roles'), t('state'), t('lastLogin')]} className="min-w-[46rem]">
                {data.items.map((user) => (
                  <tr key={user.id} className="border-b border-line">
                    <th scope="row" className="py-2 pr-4 font-normal"><Link href={`/admin/istifadeciler/${user.id}`} className="inline-flex min-h-11 flex-col justify-center hover:underline"><span className="font-semibold">{user.name}</span><span className="text-muted">{user.email}</span></Link></th>
                    <td className="pr-4">{user.roles.map(role).join(', ')}</td>
                    <td className="pr-4"><Status value={user.status} /></td>
                    <td>{user.lastLoginAt ? dateTime(user.lastLoginAt) : <span className="text-muted">{t('never')}</span>}</td>
                  </tr>
                ))}
              </Table>
            )}
            <Pager data={data} onPage={(page) => update({ page: String(page) })} />
          </>
        )}
      </Loadable>
    </>
  );
}
