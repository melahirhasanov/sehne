'use client';

import { type Permission, PERMISSIONS, type RoleRow } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';

function RoleForm({ row }: { row: RoleRow }) {
  const t = useTranslations('rolesPage');
  const { role, permission } = useLabels();
  const queries = useQueryClient();
  const [value, setValue] = useState<Permission[]>(row.permissions);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const changed = value.length !== row.permissions.length || value.some((item) => !row.permissions.includes(item));
  const save = async () => {
    setBusy(true);
    try {
      await api(`/admin/roles/${row.key}`, { method: 'PUT', body: { permissions: value } });
      await queries.invalidateQueries({ queryKey: ['roles'] });
      setResult({ tone: 'good', text: t('saved') });
    } catch (error) {
      setResult({ tone: 'bad', text: messageOf(error) });
    }
    setBusy(false);
  };
  return (
    <Section title={role(row.key)} text={t('count', { count: row.users })}>
      <fieldset>
        <legend className="sr-only">{t('legend', { role: role(row.key) })}</legend>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {PERMISSIONS.map((item) => (
            <label key={item} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5" checked={value.includes(item)} onChange={(event) => { setResult(null); setValue(event.target.checked ? [...value, item] : value.filter((other) => other !== item)); }} />
              {permission(item)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-center gap-4"><Button variant="secondary" disabled={!changed} loading={busy} onClick={() => void save()}>{t('save')}</Button>{result && <Notice tone={result.tone}>{result.text}</Notice>}</div>
    </Section>
  );
}

export function RolesPage() {
  const t = useTranslations('rolesPage');
  const { role } = useLabels();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleRow[]>('/admin/roles') });
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Loadable query={roles}>
        {(rows) => (
          <>
            {rows.filter((row) => row.editable).map((row) => <RoleForm key={row.key} row={row} />)}
            <Section title={t('fixed')} text={t('fixedText')}><ul className="border-t border-line">{rows.filter((row) => !row.editable).map((row) => <li key={row.key} className="flex min-h-12 items-center justify-between border-b border-line"><span className="font-medium">{role(row.key)}</span><span className="nums text-muted">{t('count', { count: row.users })}</span></li>)}</ul></Section>
          </>
        )}
      </Loadable>
    </>
  );
}
