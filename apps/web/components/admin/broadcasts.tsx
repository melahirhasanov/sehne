'use client';

import { type BroadcastPage, broadcastSchema } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useLabels } from '@/lib/use-labels';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Field, SelectField, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';

const PEOPLE = ['STUDENT', 'PARENT', 'TEACHER'] as const;
const BLANK = { title: '', text: '', to: '', parents: true, mail: false };

export function Broadcasts() {
  const t = useTranslations('adminBroadcasts');
  const { dateTime } = useLabels();
  const query = useQuery({ queryKey: ['broadcasts'], queryFn: () => api<BroadcastPage>('/admin/broadcasts'), staleTime: 0 });
  const [done, setDone] = useState(false);
  const { value, set, errors, change, ...draft } = useDraft(BLANK);
  const role = PEOPLE.find((item) => item === value.to);
  const send = async () => {
    setDone(false);
    const { to, parents, ...rest } = value;
    const ok = await draft.submit(broadcastSchema, async (body) => { await api('/admin/broadcasts', { method: 'POST', body }); await query.refetch(); }, { ...rest, audience: role ? { role } : to ? { groupId: to, parents } : null });
    if (!ok) return void focusFirstError();
    change(BLANK);
    setDone(true);
  };
  return (
    <>
      <PageHead title={t('title')} text={t('text')} />
      <Loadable query={query}>
        {(data) => (
          <>
            <Section title={t('new')} text={t('newText')}>
              <form noValidate className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void send(); }}>
                <SelectField label={t('to')} value={value.to} error={errors.audience} onChange={(event) => { set({ to: event.target.value }); }}><option value="">{t('choose')}</option>{PEOPLE.map((item) => <option key={item} value={item}>{t(`people.${item}`)}</option>)}{data.groups.length > 0 && <optgroup label={t('groups')}>{data.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</optgroup>}</SelectField>
                {value.to && !role && <Check checked={value.parents} onChange={(event) => set({ parents: event.target.checked })}>{t('parents')}</Check>}
                <Field label={t('subject')} maxLength={120} value={value.title} error={errors.title} onChange={(event) => set({ title: event.target.value })} />
                <TextField label={t('message')} maxLength={3000} value={value.text} error={errors.text} onChange={(event) => set({ text: event.target.value })} />
                <div><Check checked={value.mail} onChange={(event) => set({ mail: event.target.checked })}>{t('mail')}</Check><p className="text-muted">{t('mailText')}</p></div>
                {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
                {done && <Notice tone="good">{t('sent')}</Notice>}
                <div><Button type="submit" loading={draft.busy}>{t('send')}</Button></div>
              </form>
            </Section>
            <Section title={t('history')}>
              {!data.items.length ? <p className="text-muted">{t('empty')}</p> : <ul className="border-t border-line">{data.items.map((row) => <li key={row.id} className="border-b border-line py-4"><h3 className="font-body text-lg font-semibold tracking-normal break-words [font-stretch:normal]">{row.title}</h3><p className="max-w-[70ch] break-words whitespace-pre-line">{row.text}</p><p className="nums mt-1 text-muted">{row.label}. {t('readBy', { read: row.read, people: row.people })}{row.mail && `. ${t('byMail')}`}. {row.author}, {dateTime(row.createdAt)}</p></li>)}</ul>}
            </Section>
          </>
        )}
      </Loadable>
    </>
  );
}
