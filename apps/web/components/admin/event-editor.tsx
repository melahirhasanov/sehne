'use client';

import { type AdminEvent, cancelSchema, EMPTY_TEXT, EVENT_FORMATS, type EventInput, eventInputSchema, type EventOptions, type Locale, LOCALES, type MediaRow, publishSchema, TRASH_DAYS } from '@sehne/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Images, MessageCircleQuestion, PenLine, Ticket, Video } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fromBakuInput, toBakuInput } from '@/lib/baku-date';
import { focusFirstError, useDraft } from '@/lib/use-draft';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Confirm, Modal } from '../ui/confirm';
import { Field, SelectField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { LanguageChoice, LocalizedField } from '../ui/localized-field';
import { Notice } from '../ui/notice';
import { EventStatus, useEventOptions } from './events';
import { BackLink, move, Rows, RowTools, SaveBar } from './form-parts';
import { ImagePicker, saveAlt } from './image-picker';

type Draft = EventInput & { slug: string; cover: MediaRow | null };

function PublishDialog({ data, onDone }: { data: AdminEvent; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations('eventEditor');
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const draft = useDraft<{ at: string | null }>({ at: null });
  const later = when === 'later';
  const run = async () => {
    if (later && !draft.value.at) return draft.fail(new Error());
    const ok = await draft.submit(publishSchema, ({ at }) => api(`/admin/events/${data.id}/publish`, { method: 'POST', body: { at: later ? at : null } }));
    if (!ok) return;
    setOpen(false);
    await onDone(later ? t('scheduledDone') : t('publishedDone'));
  };
  const missing = Object.entries(draft.errors).filter(([name]) => name !== 'at');
  return (
    <Modal trigger={<Button>{t('publish')}</Button>} title={t('publishTitle')} text={t('publishText')} open={open} onOpenChange={setOpen}>
      <Choice legend={t('publishWhen')} name="publish-when" value={when} onChange={setWhen} options={[{ value: 'now', label: t('now') }, { value: 'later', label: t('later') }]} />
      {later && <Field label={t('publishAt')} type="datetime-local" hint={t('bakuTime')} value={toBakuInput(draft.value.at)} onChange={(event) => draft.set({ at: fromBakuInput(event.target.value) })} error={draft.errors.at ?? (draft.failure && !draft.value.at ? t('pickTime') : undefined)} />}
      {draft.failure && !(later && !draft.value.at) && <Notice tone="bad">{draft.failure}{missing.length > 0 && `: ${missing.map(([, message]) => message).join(', ')}`}</Notice>}
      <Button loading={draft.busy} onClick={() => void run()}>{later ? t('schedule') : t('publish')}</Button>
    </Modal>
  );
}

function CancelDialog({ data, onDone }: { data: AdminEvent; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations('eventEditor');
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Locale>('az');
  const draft = useDraft({ reason: EMPTY_TEXT });
  const run = async () => {
    if (!(await draft.submit(cancelSchema, (body) => api(`/admin/events/${data.id}/cancel`, { method: 'POST', body })))) return;
    setOpen(false);
    await onDone(t('cancelledDone'));
  };
  return (
    <Modal trigger={<Button variant="secondary">{t('cancel')}</Button>} title={t('cancelTitle')} text={t('cancelText')} open={open} onOpenChange={setOpen}>
      <LanguageChoice value={lang} onChange={setLang} missing={LOCALES.filter((locale) => !draft.value.reason[locale])} />
      <LocalizedField label={t('reason')} name="reason" lang={lang} multiline value={draft.value.reason} onChange={(reason) => draft.set({ reason })} errors={draft.errors} />
      {draft.failure && <Notice tone="bad">{draft.failure}</Notice>}
      <Button loading={draft.busy} onClick={() => void run()}>{t('cancel')}</Button>
    </Modal>
  );
}

function Actions({ data, dirty, onDone }: { data: AdminEvent; dirty: boolean; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations('eventEditor');
  const me = useCurrentUser();
  const router = useRouter();
  const queries = useQueryClient();
  const can = (permission: 'event.edit' | 'event.publish' | 'event.delete') => me.permissions.includes(permission);
  const act = async (path: string, message: string) => {
    await api(`/admin/events/${data.id}${path}`, { method: 'POST' });
    await onDone(message);
  };
  const copy = async () => {
    const { id } = await api<{ id: string }>(`/admin/events/${data.id}/copy`, { method: 'POST' });
    await queries.invalidateQueries({ queryKey: ['events'] });
    router.push(`/admin/tedbirler/${id}`);
  };
  const remove = async () => {
    await api(`/admin/events/${data.id}`, { method: 'DELETE' });
    await queries.invalidateQueries({ queryKey: ['events'] });
    router.push('/admin/tedbirler');
  };
  const onSite = ['published', 'cancelled', 'past'].includes(data.state);
  const live = ['published', 'scheduled', 'past'].includes(data.state);
  return (
    <div className="grid gap-4">
      {dirty ? <p>{t('saveFirst')}</p> : (
        <div className="flex flex-wrap gap-3">
          {can('event.publish') && !live && <PublishDialog data={data} onDone={onDone} />}
          {onSite && <Button asChild variant="secondary"><a href={`/tedbirler/${data.event.slug}`} target="_blank" rel="noreferrer">{t('view')}<ExternalLink aria-hidden className="size-5" /></a></Button>}
          {me.permissions.includes('ticket.edit') && <Button asChild variant="secondary"><Link href={`/admin/tedbirler/${data.id}/biletler`}><Ticket aria-hidden className="size-5" />{t('tickets')}</Link></Button>}
          {me.permissions.includes('ticket.edit') && <Button asChild variant="secondary"><Link href={`/admin/tedbirler/${data.id}/imza`}><PenLine aria-hidden className="size-5" />{t('signing')}</Link></Button>}
          {me.permissions.includes('event.live') && <Button asChild variant="secondary"><Link href={`/admin/tedbirler/${data.id}/canli`}><MessageCircleQuestion aria-hidden className="size-5" />{t('live')}</Link></Button>}
          {me.permissions.includes('meeting.run') && <Button asChild variant="secondary"><Link href={`/admin/tedbirler/${data.id}/onlayn`}><Video aria-hidden className="size-5" />{t('room')}</Link></Button>}
          {can('event.edit') && <Button asChild variant="secondary"><Link href={`/admin/tedbirler/${data.id}/arxiv`}><Images aria-hidden className="size-5" />{t('archive')}</Link></Button>}
          {can('event.publish') && live && <Confirm label={t('unpublish')} title={t('unpublishTitle')} text={t('unpublishText')} action={() => act('/unpublish', t('unpublishedDone'))} />}
          {can('event.publish') && live && data.state !== 'past' && <CancelDialog data={data} onDone={onDone} />}
          {can('event.edit') && <Confirm label={t('copy')} title={t('copyTitle')} text={t('copyText')} action={copy} />}
          {can('event.delete') && <Confirm label={t('delete')} title={t('deleteTitle')} text={t('deleteText', { days: TRASH_DAYS })} action={remove} />}
        </div>
      )}
      {!can('event.publish') && data.state === 'draft' && <p className="text-muted">{t('needPublisher')}</p>}
    </div>
  );
}

function Guests({ ids, options, onChange }: { ids: string[]; options: EventOptions; onChange: (ids: string[]) => void }) {
  const t = useTranslations('eventEditor');
  const nameOf = (id: string) => options.guests.find((guest) => guest.id === id)?.name ?? '';
  const rest = options.guests.filter((guest) => !ids.includes(guest.id));
  return (
    <div className="grid gap-5">
      {ids.length ? <ol className="border-t border-line">{ids.map((id, index) => <li key={id} className="flex items-center justify-between gap-3 border-b border-line py-1"><span className="font-medium">{nameOf(id)}</span><RowTools name={nameOf(id)} index={index} count={ids.length} onMove={(to) => onChange(move(ids, index, to))} onRemove={() => onChange(ids.filter((other) => other !== id))} /></li>)}</ol> : <p className="text-muted">{t('noGuests')}</p>}
      <div className="max-w-md"><SelectField label={t('addGuest')} value="" disabled={!rest.length} onChange={(event) => onChange([...ids, event.target.value])}><option value="">{rest.length ? t('choose') : t('noMoreGuests')}</option>{rest.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}</SelectField></div>
    </div>
  );
}

function Editor({ data, options, reload }: { data: AdminEvent; options: EventOptions; reload: () => Promise<unknown> }) {
  const t = useTranslations('eventEditor');
  const me = useCurrentUser();
  const { dateTime } = useLabels();
  const [lang, setLang] = useState<Locale>('az');
  const [done, setDone] = useState<string | null>(null);
  const draft = useDraft<Draft>({ ...data.event, cover: data.cover });
  const { value, set, errors } = draft;
  const text = { lang, errors };
  const halls = options.venues.find((venue) => venue.id === value.venueId)?.halls ?? [];
  const missing = LOCALES.filter((locale) => !value.title[locale] || !value.summary[locale] || !value.description[locale]);
  const finish = async (message: string) => {
    await reload();
    setDone(message);
  };
  const save = async () => {
    setDone(null);
    const ok = await draft.submit(eventInputSchema, async (event) => {
      await saveAlt(value.cover, data.cover);
      await api(`/admin/events/${data.id}`, { method: 'PUT', body: { version: data.version, event: { ...event, coverId: value.cover?.id ?? null } } });
      await finish(t('saved'));
    });
    if (!ok) focusFirstError();
  };
  const hallSelect = (hallId: string | null, onChange: (id: string | null) => void, error?: string) => (
    <SelectField label={t('hall')} value={hallId ?? ''} disabled={!halls.length} error={error} onChange={(event) => onChange(event.target.value || null)}><option value="">{t('noHall')}</option>{halls.map((hall) => <option key={hall.id} value={hall.id}>{hall.name}</option>)}</SelectField>
  );
  const date = (label: string, iso: string | null, onChange: (iso: string | null) => void, error?: string, hint?: string) => <Field label={label} type="datetime-local" value={toBakuInput(iso)} hint={hint} error={error} onChange={(event) => onChange(fromBakuInput(event.target.value))} />;
  const canEdit = me.permissions.includes('event.edit');
  return (
    <>
      <PageHead title={data.event.title.az}><EventStatus value={data.state} /></PageHead>
      {data.state === 'scheduled' && data.publishAt && <p className="mb-6">{t('scheduledFor', { date: dateTime(data.publishAt) })}</p>}
      {data.state === 'cancelled' && <Notice tone="bad" className="mb-6">{data.cancelReason.az}</Notice>}
      <Section title={t('state')}><Actions data={data} dirty={draft.dirty} onDone={finish} /></Section>
      <fieldset disabled={!canEdit} className="min-w-0">
        <legend className="sr-only">{t('content')}</legend>
        <div className="border-t border-line py-6"><LanguageChoice value={lang} onChange={setLang} missing={missing} /></div>
        <Section title={t('about')} text={t('aboutText')}>
          <div className="grid gap-5">
            <LocalizedField {...text} label={t('title')} name="title" value={value.title} onChange={(title) => set({ title })} />
            <LocalizedField {...text} label={t('summary')} name="summary" hint={t('summaryHint')} value={value.summary} onChange={(summary) => set({ summary })} />
            <LocalizedField {...text} multiline label={t('description')} name="description" hint={t('descriptionHint')} value={value.description} onChange={(description) => set({ description })} />
          </div>
        </Section>
        <Section title={t('timePlace')}>
          <div className="grid gap-5 sm:grid-cols-2">
            {date(t('startsAt'), value.startsAt, (startsAt) => set({ startsAt }), errors.startsAt, t('bakuTime'))}
            {date(t('endsAt'), value.endsAt, (endsAt) => set({ endsAt }), errors.endsAt)}
            <SelectField label={t('type')} value={value.typeId} onChange={(event) => set({ typeId: event.target.value })}>{options.types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</SelectField>
            <SelectField label={t('format')} value={value.format} onChange={(event) => set({ format: event.target.value as EventInput['format'] })}>{EVENT_FORMATS.map((format) => <option key={format} value={format}>{t(`formats.${format}`)}</option>)}</SelectField>
            <SelectField label={t('venue')} error={errors.venueId} value={value.venueId ?? ''} onChange={(event) => set({ venueId: event.target.value || null, hallId: null, sessions: value.sessions.map((item) => ({ ...item, hallId: null })) })}><option value="">{t('noVenue')}</option>{options.venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}</SelectField>
            {hallSelect(value.hallId, (hallId) => set({ hallId }), errors.hallId)}
            <Field label={t('age')} type="number" inputMode="numeric" min={1} max={21} hint={t('ageHint')} error={errors.ageLimit} value={value.ageLimit ?? ''} onChange={(event) => set({ ageLimit: event.target.value === '' ? null : Number(event.target.value) })} />
          </div>
        </Section>
        <Section title={t('cover')} text={t('coverText')}><ImagePicker label={t('coverPick')} hint={t('coverHint')} lang={lang} value={value.cover} onChange={(cover) => set({ cover })} /></Section>
        <Section title={t('guests')} text={t('guestsText')}><Guests ids={value.guestIds} options={options} onChange={(guestIds) => set({ guestIds })} /></Section>
        <Section title={t('program')} text={t('programText')}>
          <Rows items={value.sessions} onChange={(sessions) => set({ sessions })} empty={t('noProgram')} add={t('addSession')} name={(item, index) => item.title.az || t('session', { number: index + 1 })} create={() => ({ startsAt: value.sessions.at(-1)?.endsAt ?? value.startsAt ?? '', endsAt: null, title: EMPTY_TEXT, hallId: value.hallId, speakerId: null })}>
            {(item, update, index) => (
              <>
                <LocalizedField {...text} label={t('sessionTitle')} name={`sessions.${index}.title`} value={item.title} onChange={(title) => update({ title })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {date(t('startsAt'), item.startsAt || null, (startsAt) => update({ startsAt: startsAt ?? '' }), errors[`sessions.${index}.startsAt`])}
                  {date(t('endsAt'), item.endsAt, (endsAt) => update({ endsAt }), errors[`sessions.${index}.endsAt`])}
                  {hallSelect(item.hallId, (hallId) => update({ hallId }))}
                  <SelectField label={t('guest')} value={item.speakerId ?? ''} onChange={(event) => update({ speakerId: event.target.value || null })}><option value="">{t('nobody')}</option>{options.guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}</SelectField>
                </div>
              </>
            )}
          </Rows>
        </Section>
        <Section title={t('faq')}>
          <Rows movable items={value.faq} onChange={(faq) => set({ faq })} empty={t('noFaq')} add={t('addQuestion')} name={(item, index) => item.question.az || t('questionNumber', { number: index + 1 })} create={() => ({ question: EMPTY_TEXT, answer: EMPTY_TEXT })}>
            {(item, update, index) => (
              <>
                <LocalizedField {...text} label={t('question')} name={`faq.${index}.question`} value={item.question} onChange={(question) => update({ question })} />
                <LocalizedField {...text} multiline label={t('answer')} name={`faq.${index}.answer`} value={item.answer} onChange={(answer) => update({ answer })} />
              </>
            )}
          </Rows>
        </Section>
        <Section title={t('refund')}><LocalizedField {...text} multiline label={t('refundLabel')} name="refund" value={value.refund} onChange={(refund) => set({ refund })} /></Section>
        <Section title={t('sponsors')}>
          <Rows movable items={value.sponsors} onChange={(sponsors) => set({ sponsors })} empty={t('noSponsors')} add={t('addSponsor')} name={(item, index) => item.name || t('sponsorNumber', { number: index + 1 })} create={() => ({ name: '', url: '' })}>
            {(item, update, index) => <div className="grid gap-4 sm:grid-cols-2"><Field label={t('sponsorName')} value={item.name} error={errors[`sponsors.${index}.name`]} onChange={(event) => update({ name: event.target.value })} /><Field label={t('sponsorUrl')} type="url" inputMode="url" value={item.url} error={errors[`sponsors.${index}.url`]} onChange={(event) => update({ url: event.target.value })} /></div>}
          </Rows>
        </Section>
        <Section title={t('address')} text={data.everPublished ? t('addressLocked') : t('addressText')}><Field className="max-w-xl" label={t('slug')} value={value.slug} disabled={data.everPublished} spellCheck={false} hint={`/tedbirler/${value.slug}`} error={errors.slug} onChange={(event) => set({ slug: event.target.value })} /></Section>
      </fieldset>
      {canEdit && <SaveBar dirty={draft.dirty} busy={draft.busy} failure={draft.failure} done={done} onSave={() => void save()} />}
    </>
  );
}

export function EventEditor({ id }: { id: string }) {
  const t = useTranslations('adminEvents');
  const queries = useQueryClient();
  const options = useEventOptions();
  // Redaktə zamanı fonda yenilənmə olmur: yazılan mətn itməsin.
  const event = useQuery({ queryKey: ['event', id], queryFn: () => api<AdminEvent>(`/admin/events/${id}`), refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 });
  const reload = async () => {
    void queries.invalidateQueries({ queryKey: ['events'] });
    await event.refetch();
  };
  return (
    <>
      <BackLink href="/admin/tedbirler">{t('list')}</BackLink>
      <Loadable query={options}>{(loaded) => <Loadable query={event}>{(data) => <Editor key={data.id} data={data} options={loaded} reload={reload} />}</Loadable>}</Loadable>
    </>
  );
}
