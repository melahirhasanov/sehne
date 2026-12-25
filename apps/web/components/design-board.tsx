'use client';

import { ArrowLeft, Check, Clock, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { type ReactNode, useState } from 'react';
import { type Mode, MODES, themeStyle } from '@/lib/theme';
import { SceneBoard } from './stage/scene-board';
import { SystemStatus } from './system-status';
import { Button } from './ui/button';
import { Choice } from './ui/choice';
import { Field, SelectField } from './ui/field';

function Block({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="grid gap-6 border-t border-line px-5 py-10 sm:px-10 lg:grid-cols-[16rem_1fr]">
      <h2 className="text-2xl">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const STATUS = { present: { icon: Check, color: 'text-good' }, late: { icon: Clock, color: 'text-warn' }, absent: { icon: X, color: 'text-bad' } } as const;
const ROWS = [
  { name: 'Aysel M.', status: 'present', quiz: 92, average: 88 },
  { name: 'Əli Q.', status: 'late', quiz: 74, average: 79 },
  { name: 'Nigar Ş.', status: 'absent', quiz: null, average: 65 },
] as const;

export function DesignBoard() {
  const t = useTranslations('design');
  const nav = useTranslations('nav');
  const [mode, setMode] = useState<Mode>('dark');
  const [email, setEmail] = useState('aysel.example.com');
  return (
    <main className="theme min-h-svh" style={themeStyle(mode)}>
      <header className="grid gap-8 px-5 py-8 sm:px-10">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 justify-self-start font-medium hover:underline"><ArrowLeft aria-hidden className="size-5" />{nav('brand')}</Link>
        <div><h1 className="text-5xl sm:text-6xl">{t('title')}</h1><p className="mt-4 max-w-prose text-lg">{t('text')}</p></div>
        <div className="flex flex-wrap gap-6">
          <Choice legend={t('mode')} name="mode" value={mode} onChange={setMode} options={MODES.map((value) => ({ value, label: t(value) }))} />
        </div>
      </header>
      <Block title={t('type')}>
        <p className="display text-4xl sm:text-6xl">{t('typeSample')}</p>
        <p className="mt-6 text-2xl break-words">{t('alphabet')}</p>
        <p className="mt-4 max-w-[65ch] text-lg text-muted">{t('typeBody')}</p>
      </Block>
      <Block title={t('buttons')}>
        <div className="flex flex-wrap gap-4">
          <Button>{t('primary')}</Button><Button variant="secondary">{t('secondary')}</Button><Button variant="quiet">{t('quiet')}</Button>
          <Button loading>{t('loading')}</Button><Button disabled>{t('disabled')}</Button>
        </div>
      </Block>
      <Block title={t('form')}>
        <form className="grid max-w-md gap-5" onSubmit={(event) => event.preventDefault()}>
          <Field label={t('email')} type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} error={email.includes('@') ? undefined : t('emailError')} />
          <SelectField label={t('group')} defaultValue="a"><option value="a">{t('groupA')}</option><option value="b">{t('groupB')}</option></SelectField>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" defaultChecked className="size-5" />{t('agree')}</label>
        </form>
      </Block>
      <Block id="table" title={t('table')}>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('table')}>
          <table className="w-full min-w-[34rem] text-left">
            <thead><tr className="border-b-2 border-line">{(['student', 'attendance', 'quiz', 'average'] as const).map((key) => <th key={key} scope="col" className="py-3 pr-4 font-semibold">{t(key)}</th>)}</tr></thead>
            <tbody>
              {ROWS.map((row) => {
                const { icon: Icon, color } = STATUS[row.status];
                return (
                  <tr key={row.name} className="border-b border-line">
                    <th scope="row" className="py-3.5 pr-4 font-medium">{row.name}</th>
                    <td className={`pr-4 font-medium ${color}`}><span className="inline-flex items-center gap-1.5"><Icon aria-hidden className="size-4" />{t(row.status)}</span></td>
                    <td className="pr-4">{row.quiz === null ? <span className="text-muted">{t('pending')}</span> : `${row.quiz}%`}</td>
                    <td className="font-semibold">{row.average}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-8 border border-dashed border-line p-8 text-center"><p className="text-lg font-semibold">{t('empty')}</p><p className="mt-1 text-muted">{t('emptyText')}</p></div>
      </Block>
      <Block title={t('dialog')}>
        <Dialog.Root>
          <Dialog.Trigger asChild><Button variant="secondary">{t('dialogOpen')}</Button></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
            <Dialog.Content className="theme fixed top-1/2 left-1/2 z-50 grid w-[min(30rem,calc(100vw-2rem))] -translate-1/2 gap-4 p-6 sm:p-8" style={themeStyle(mode)}>
              <Dialog.Title className="text-3xl">{t('dialogTitle')}</Dialog.Title>
              <Dialog.Description className="text-lg">{t('dialogText')}</Dialog.Description>
              <div className="mt-2 flex flex-wrap gap-3"><Dialog.Close asChild><Button>{t('dialogYes')}</Button></Dialog.Close><Dialog.Close asChild><Button variant="secondary">{t('dialogNo')}</Button></Dialog.Close></div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </Block>
      <Block id="scenes" title={t('scenesTitle')}><SceneBoard /></Block>
      <Block title={t('system')}><SystemStatus /></Block>
    </main>
  );
}
