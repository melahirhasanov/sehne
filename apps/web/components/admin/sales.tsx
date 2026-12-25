'use client';

import { type AdminSales, EMPTY_TEXT, type Locale, LOCALES, QUESTION_KINDS, type Question, SALES_MODES, type SalesInput, salesInputSchema, type SalesMode } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { uuid } from '@/lib/uuid';
import { PageHead, Section } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Confirm } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { MoneyField } from '../ui/money-field';
import { Notice } from '../ui/notice';
import { Table } from '../ui/table';
import { BackLink, Rows, SaveBar } from './form-parts';

type TypeInput = SalesInput['types'][number];
const NEW_TYPE: TypeInput = { name: EMPTY_TEXT, description: EMPTY_TEXT, price: 0, quantity: 100, minPerOrder: 1, maxPerOrder: 10, salesFrom: null, salesTo: null, active: true, withBook: false };

function Invite({ data, reload }: { data: AdminSales; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminSales');
  const [message, setMessage] = useState('');
  const copy = () => navigator.clipboard.writeText(data.inviteUrl).then(() => setMessage(t('copied')), () => setMessage(t('copyFailed')));
  const renew = async () => {
    await api(`/admin/events/${data.eventId}/invite`, { method: 'POST' });
    setMessage('');
    await reload();
  };
  return (
    <div className="grid gap-4">
      <Field label={t('invite')} readOnly value={data.inviteUrl} onFocus={(event) => event.target.select()} />
      <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => void copy()}>{t('copy')}</Button><Confirm label={t('renew')} title={t('renewTitle')} text={t('renewText')} action={renew} /></div>
      <p role="status" className="empty:hidden">{message}</p>
    </div>
  );
}

function Editor({ data, reload, done, setDone }: { data: AdminSales; reload: () => Promise<unknown>; done: string | null; setDone: (done: string | null) => void }) {
  const t = useTranslations('adminSales');
  const { dateTime } = useLabels();
  const queries = useQueryClient();
  const [lang, setLang] = useState<Locale>('az');
  const draft = useDraft<SalesInput>({ mode: data.mode, waitlist: data.waitlist, refundHours: data.refundHours, questions: data.questions, types: data.types });
  const { value, set, errors } = draft;
  const text = { lang, errors };
  const total = value.types.reduce((sum, type) => sum + (type.active ? type.quantity || 0 : 0), 0);
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(salesInputSchema, async (body) => {
      await api(`/admin/events/${data.eventId}/sales`, { method: 'PUT', body });
      await reload();
      setDone(t('saved'));
    });
    if (!ok) focusFirstError();
  };
  const removeWaiting = async (id: string) => {
    await api(`/admin/waitlist/${id}`, { method: 'DELETE' });
    await queries.invalidateQueries({ queryKey: ['sales', data.eventId] });
  };
  const count = (label: string, current: number, onChange: (next: number) => void, error?: string, hint?: string) => <Field label={label} type="number" inputMode="numeric" min={0} value={Number.isFinite(current) ? current : ''} hint={hint} error={error} onChange={(event) => onChange(event.target.value === '' ? Number.NaN : Number(event.target.value))} />;
  const date = (label: string, hint: string, iso: string | null, onChange: (iso: string | null) => void, error?: string) => <Field label={label} type="datetime-local" hint={hint} value={toBakuInput(iso)} error={error} onChange={(event) => onChange(fromBakuInput(event.target.value))} />;
  return (
    <>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => value.types.some((type) => !type.name[locale]) || value.questions.some((question) => !question.label[locale]))} /></div>
      <Section title={t('types')} text={t('typesText')}>
        {data.hallCapacity !== null && total > data.hallCapacity && <Notice className="mb-5">{t('capacity', { capacity: data.hallCapacity, total })}</Notice>}
        <Rows movable items={value.types} onChange={(types) => set({ types })} empty={t('noTypes')} add={t('addType')} name={(item, index) => item.name.az || t('typeNumber', { number: index + 1 })} create={() => ({ ...NEW_TYPE })}>
          {(item, update, index) => {
            const at = `types.${index}`;
            const taken = item.id ? (data.taken[item.id] ?? 0) : 0;
            const sold = item.id ? (data.sold[item.id] ?? 0) : 0;
            return (
              <>
                <LocalizedField {...text} label={t('name')} name={`${at}.name`} value={item.name} onChange={(name) => update({ name })} />
                <LocalizedField {...text} label={t('description')} name={`${at}.description`} value={item.description} onChange={(description) => update({ description })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <MoneyField label={t('price')} hint={t('priceHint')} value={item.price} error={errors[`${at}.price`]} onChange={(price) => update({ price })} />
                  {count(t('quantity'), item.quantity, (quantity) => update({ quantity }), errors[`${at}.quantity`], taken ? t('taken', { sold, held: taken - sold }) : undefined)}
                  {count(t('min'), item.minPerOrder, (minPerOrder) => update({ minPerOrder }), errors[`${at}.minPerOrder`], t('groupHint'))}
                  {count(t('max'), item.maxPerOrder, (maxPerOrder) => update({ maxPerOrder }), errors[`${at}.maxPerOrder`])}
                  {date(t('from'), t('fromHint'), item.salesFrom, (salesFrom) => update({ salesFrom }), errors[`${at}.salesFrom`])}
                  {date(t('to'), t('toHint'), item.salesTo, (salesTo) => update({ salesTo }), errors[`${at}.salesTo`])}
                </div>
                <Check checked={item.active} onChange={(event) => update({ active: event.target.checked })}>{t('active')}</Check>
                {(data.signing || item.withBook) && <Check checked={item.withBook} onChange={(event) => update({ withBook: event.target.checked })}>{t('withBook')}</Check>}
              </>
            );
          }}
        </Rows>
      </Section>
      <Section title={t('rules')} text={t('rulesText')}>
        <div className="grid max-w-xl gap-5">
          <SelectField label={t('mode')} value={value.mode} onChange={(event) => set({ mode: event.target.value as SalesMode })}>{SALES_MODES.map((mode) => <option key={mode} value={mode}>{t(`modes.${mode}`)}</option>)}</SelectField>
          <p>{t(`modeText.${value.mode}`)}</p>
          {value.mode === 'INVITE' && data.inviteUrl && <Invite data={data} reload={() => queries.invalidateQueries({ queryKey: ['sales', data.eventId] })} />}
          {value.mode !== 'APPROVAL' && <Check checked={value.waitlist} onChange={(event) => set({ waitlist: event.target.checked })}>{t('waitlist')}</Check>}
          <Check checked={value.refundHours !== null} onChange={(event) => set({ refundHours: event.target.checked ? 24 : null })}>{t('refunds')}</Check>
          {value.refundHours !== null && count(t('refundHours'), value.refundHours, (refundHours) => set({ refundHours }), errors.refundHours, t('refundHint'))}
        </div>
      </Section>
      <Section title={t('questions')} text={t('questionsText')}>
        <Rows<Question> movable items={value.questions} onChange={(questions) => set({ questions })} empty={t('noQuestions')} add={t('addQuestion')} name={(item, index) => item.label.az || t('questionNumber', { number: index + 1 })} create={() => ({ id: uuid().slice(0, 8), label: EMPTY_TEXT, kind: 'TEXT', options: [], required: false })}>
          {(item, update, index) => (
            <>
              <LocalizedField {...text} label={t('label')} name={`questions.${index}.label`} value={item.label} onChange={(label) => update({ label })} />
              <div className="max-w-xs"><SelectField label={t('kind')} value={item.kind} onChange={(event) => update({ kind: event.target.value as Question['kind'], options: event.target.value === 'CHOICE' ? [EMPTY_TEXT, EMPTY_TEXT] : [] })}>{QUESTION_KINDS.map((kind) => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}</SelectField></div>
              {item.kind === 'CHOICE' && (
                <div className="border-l-2 border-line pl-4">
                  <Rows items={item.options} onChange={(options) => update({ options })} empty={t('noOptions')} add={t('addOption')} name={(option, number) => option.az || t('optionNumber', { number: number + 1 })} create={() => EMPTY_TEXT}>
                    {(option, change, number) => <LocalizedField {...text} label={t('optionNumber', { number: number + 1 })} name={`questions.${index}.options.${number}`} value={option} onChange={change} />}
                  </Rows>
                  {errors[`questions.${index}.options`] && <Notice tone="bad" className="mt-3">{errors[`questions.${index}.options`]}</Notice>}
                </div>
              )}
              <Check checked={item.required} onChange={(event) => update({ required: event.target.checked })}>{t('required')}</Check>
            </>
          )}
        </Rows>
      </Section>
      <Section title={t('waiting')} text={t('waitingText')}>
        {!data.waiting.length ? <p className="text-muted">{t('noWaiting')}</p> : (
          <Table label={t('waiting')} head={[t('person'), t('ticket'), t('count'), t('since'), '']}>
            {data.waiting.map((row) => <tr key={row.id} className="border-b border-line"><th scope="row" className="py-2 pr-4 font-normal"><span className="font-semibold">{row.name}</span><br /><span className="text-muted">{row.email}</span></th><td className="pr-4">{row.type}</td><td className="pr-4">{row.quantity}</td><td className="pr-4">{dateTime(row.createdAt)}</td><td className="py-2"><Confirm label={t('remove')} title={t('removeTitle')} text={t('removeText', { name: row.name })} action={() => removeWaiting(row.id)} /></td></tr>)}
          </Table>
        )}
      </Section>
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}

export function SalesEditor({ id }: { id: string }) {
  const t = useTranslations('adminSales');
  // Saxlama cavabı burada qalır: forma təzələnəndə itməsin.
  const [done, setDone] = useState<string | null>(null);
  const sales = useQuery({ queryKey: ['sales', id], queryFn: () => api<AdminSales>(`/admin/events/${id}/sales`), refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  return (
    <>
      <BackLink href={`/admin/tedbirler/${id}`}>{t('toEvent')}</BackLink>
      <Loadable query={sales}>
        {(data) => (
          <>
            <PageHead title={t('title', { name: data.title })} />
            {/* Yeni növlər serverdən id alandan sonra forma təzələnir ki, ikinci saxlama onları təkrar yaratmasın. */}
            <Editor key={data.types.map((type) => type.id).join()} data={data} reload={sales.refetch} done={done} setDone={setDone} />
          </>
        )}
      </Loadable>
    </>
  );
}
