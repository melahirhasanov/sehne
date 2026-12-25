'use client';

import { type AdminCoursePage, type CertificateRules, certificateRulesSchema, type CoursePageInput, coursePageSchema, EMPTY_TEXT, type GroupCertificateRow, type GroupCertificates, type Locale, LOCALES, type Localized, type MediaRow, revokeSchema, slugify } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useDates } from '@/lib/use-dates';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Check } from '../ui/check';
import { Modal } from '../ui/confirm';
import { Field, TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { MoneyField } from '../ui/money-field';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';
import { BackLink, Rows, SaveBar } from './form-parts';
import { ImagePicker, saveAlt } from './image-picker';

function RulesForm({ courseId, rules, reload }: { courseId: string; rules: CertificateRules; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCourseSite');
  const [done, setDone] = useState(false);
  const { value, set, errors, ...draft } = useDraft(rules);
  const save = async () => { setDone(false); if (await draft.submit(certificateRulesSchema, async (body) => { await api(`/admin/courses/${courseId}/certificate-rules`, { method: 'PUT', body }); await reload(); })) setDone(true); else focusFirstError(); };
  return (
    <div className="grid justify-items-start gap-5">
      <Check checked={value.certificates} onChange={(event) => set({ certificates: event.target.checked })}>{t('certificatesOn')}</Check>
      {value.certificates && <div className="grid gap-5 sm:grid-cols-2"><NumberField label={t('pass')} hint={t('passHint')} value={value.passPercent} error={errors.passPercent} onChange={(passPercent) => set({ passPercent: passPercent ?? NaN })} /><NumberField label={t('diploma')} hint={t('diplomaHint')} value={value.diplomaPercent} error={errors.diplomaPercent} onChange={(diplomaPercent) => set({ diplomaPercent: diplomaPercent ?? NaN })} /></div>}
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <div className="flex flex-wrap items-center gap-4"><Button variant="secondary" loading={draft.busy} disabled={!draft.dirty} onClick={() => void save()}>{t('saveRules')}</Button><p role="status" className="text-good">{done && !draft.dirty && t('rulesSaved')}</p></div>
    </div>
  );
}

type Draft = Omit<CoursePageInput, 'coverId'> & { cover: MediaRow | null };
function Editor({ id, data, reload }: { id: string; data: AdminCoursePage; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCourseSite');
  const me = useCurrentUser();
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const [touched, setTouched] = useState(data.page.slug !== '' && data.page.slug !== slugify(data.page.title.az));
  const { value, set, errors, ...draft } = useDraft<Draft & { coverId?: unknown }>({ ...data.page, cover: data.cover });
  const save = async () => {
    setDone(null);
    const { cover, ...rest } = value;
    const ok = await draft.submit(coursePageSchema, async (body) => { await saveAlt(cover, data.cover); await api(`/admin/courses/${id}/page`, { method: 'PUT', body }); await reload(); setDone(t('saved')); }, { ...rest, coverId: cover?.id ?? null });
    if (!ok) focusFirstError();
  };
  const text = { lang, errors };
  return (
    <>
      <PageHead title={t('title')} text={data.name}>{data.page.visible && <Button asChild variant="secondary"><a href={`/kurslar/${data.page.slug}`} target="_blank" rel="noreferrer">{t('view')}<ExternalLink aria-hidden className="size-5" /></a></Button>}</PageHead>
      <Section title={t('show')} text={t('showText')}><Check checked={value.visible} onChange={(event) => set({ visible: event.target.checked })}>{t('visible')}</Check></Section>
      <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !value.title[locale] || !value.summary[locale])} /></div>
      <Section title={t('about')}>
        <div className="grid gap-5">
          <LocalizedField {...text} label={t('name')} name="title" value={value.title} onChange={(title) => set({ title, ...(!touched && !data.page.visible && { slug: slugify(title.az) }) })} />
          <Field label={t('slug')} hint={t('slugHint')} value={value.slug} error={errors.slug} onChange={(event) => { setTouched(true); set({ slug: event.target.value }); }} />
          <LocalizedField {...text} multiline label={t('summary')} hint={t('summaryHint')} name="summary" value={value.summary} onChange={(summary) => set({ summary })} />
          <LocalizedField {...text} multiline label={t('body')} name="body" value={value.body} onChange={(body) => set({ body })} />
          <ImagePicker label={t('addCover')} hint={t('coverHint')} lang={lang} value={value.cover} onChange={(cover) => set({ cover })} />
        </div>
      </Section>
      <Section title={t('program')} text={t('programText')}>
        <Rows<{ text: Localized }> items={value.program.map((item) => ({ text: item }))} onChange={(rows) => set({ program: rows.map((row) => row.text) })} movable empty={t('noProgram')} add={t('addTopic')} create={() => ({ text: EMPTY_TEXT })} name={(row, index) => row.text.az || String(index + 1)}>{(row, update, index) => <LocalizedField {...text} label={t('topic', { number: index + 1 })} name={`program.${index}`} value={row.text} onChange={(next) => update({ text: next })} />}</Rows>
      </Section>
      <Section title={t('terms')}>
        <div className="grid gap-5 sm:max-w-md">
          <Check checked={value.price !== null} onChange={(event) => set({ price: event.target.checked ? 0 : null })}>{t('priceOn')}</Check>
          {value.price !== null && <MoneyField label={t('price')} hint={t('priceHint')} value={value.price} error={errors.price} onChange={(price) => set({ price })} />}
          <NumberField label={t('ageFrom')} hint={t('ageHint')} value={value.ageFrom} error={errors.ageFrom} onChange={(ageFrom) => set({ ageFrom })} />
        </div>
      </Section>
      {me.permissions.includes('certificate.manage') && <Section title={t('certificates')} text={t('certificatesText')}><RulesForm courseId={id} rules={data.rules} reload={reload} /></Section>}
      <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />
    </>
  );
}
export function CoursePageEditor({ id }: { id: string }) {
  const t = useTranslations('adminCourseSite');
  const query = useQuery({ queryKey: ['course-page', id], queryFn: () => api<AdminCoursePage>(`/admin/courses/${id}/page`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><BackLink href={`/admin/kurslar/${id}`}>{t('toCourse')}</BackLink><Loadable query={query}>{(data) => <Editor id={id} data={data} reload={query.refetch} />}</Loadable></>;
}

// Qrupun sertifikatları

function Revoke({ row, reload }: { row: GroupCertificateRow; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCerts');
  const [open, setOpen] = useState(false);
  const { value, set, errors, ...draft } = useDraft({ reason: '' });
  const send = async () => { if (await draft.submit(revokeSchema, async (body) => { await api(`/admin/certificates/${row.issued!.code}/revoke`, { method: 'POST', body }); await reload(); })) setOpen(false); };
  return (
    <Modal trigger={<Button variant="quiet" aria-label={t('revokeNamed', { name: row.name })}>{t('revoke')}</Button>} title={t('revokeTitle', { name: row.name })} text={t('revokeText')} open={open} onOpenChange={setOpen}>
      <TextField label={t('reason')} maxLength={300} value={value.reason} error={errors.reason} onChange={(event) => set({ reason: event.target.value })} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void send()}>{t('revoke')}</Button>
    </Modal>
  );
}

const active = (row: GroupCertificateRow) => row.issued !== null && row.issued.revoked === null;
function Issue({ id, data, reload }: { id: string; data: GroupCertificates; reload: () => Promise<unknown> }) {
  const t = useTranslations('adminCerts');
  const { day } = useDates();
  const can = (row: GroupCertificateRow) => data.ended && data.rules.certificates && row.suggested !== null;
  const [chosen, setChosen] = useState<string[]>(() => data.rows.filter((row) => can(row) && !row.issued && !row.unchecked).map((row) => row.id));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const issue = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api(`/admin/groups/${id}/certificates`, { method: 'POST', body: { studentIds: chosen } });
      setMessage({ tone: 'good', text: t('issued', { count: chosen.length }) });
      setChosen([]);
      await reload();
    } catch (reason) {
      setMessage({ tone: 'bad', text: messageOf(reason) });
    }
    setBusy(false);
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {!data.rules.certificates ? <Notice>{t('off')}</Notice> : !data.ended && <Notice>{t('notEnded', { date: day(data.endsOn) })}</Notice>}
      <p>{t('rules', { pass: data.rules.passPercent, diploma: data.rules.diplomaPercent })}</p>
      {!data.rows.length ? <p className="text-muted">{t('noStudents')}</p> : (
        <ul className="border-t border-line">
          {data.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3">
              <div className="min-w-0"><Check disabled={!can(row)} checked={chosen.includes(row.id)} onChange={(event) => setChosen(event.target.checked ? [...chosen, row.id] : chosen.filter((item) => item !== row.id))}>{row.name}</Check><p className="pl-8 text-muted">{row.average === null ? t('noScore') : t('average', { percent: row.average })}. {row.suggested ? t(`gets.${row.suggested}`) : t('gets.none')}{row.unchecked > 0 && <span className="font-medium text-warn">. {t('unchecked', { count: row.unchecked })}</span>}</p></div>
              {row.issued && (active(row) ? <p className="flex flex-wrap items-center gap-x-3"><a className="nums inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline" href={`/sertifikat/${row.issued.code}`} target="_blank" rel="noreferrer">{t('given', { code: row.issued.code, percent: row.issued.percent ?? 0 })}</a><Revoke row={row} reload={reload} /></p> : <p className="text-warn">{t('revoked', { reason: row.issued.revoked ?? '' })}</p>)}
            </li>
          ))}
        </ul>
      )}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {data.ended && data.rules.certificates && data.rows.length > 0 && <div><Button loading={busy} disabled={!chosen.length} onClick={() => void issue()}>{t('issue', { count: chosen.length })}</Button></div>}
    </div>
  );
}
export function GroupCertificatesPage({ courseId, id }: { courseId: string; id: string }) {
  const t = useTranslations('adminCerts');
  const query = useQuery({ queryKey: ['group-certificates', id], queryFn: () => api<GroupCertificates>(`/admin/groups/${id}/certificates`), refetchOnWindowFocus: false, staleTime: 0, gcTime: 0 });
  return <><BackLink href={`/admin/kurslar/${courseId}/qrup/${id}`}>{t('toGroup')}</BackLink><PageHead title={t('title')} text={t('text')} /><Loadable query={query}>{(data) => <Issue id={id} data={data} reload={query.refetch} />}</Loadable></>;
}
