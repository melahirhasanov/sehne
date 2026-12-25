'use client';

import type { PageData } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useDates } from '@/lib/use-dates';
import { Notice } from '../ui/notice';
import { Prose } from './prose';
import { useSite } from './site-context';
import { SiteShell } from './site-shell';

export function StaticPage({ page }: { page: PageData }) {
  const t = useTranslations('page');
  const { day } = useDates();
  const site = useSite();
  const lang = page.translated ? undefined : 'az';
  const contact = [site.address && [t('address'), site.address, ''], site.phone && [t('phone'), site.phone, `tel:${site.phone.replace(/[^+\d]/g, '')}`], site.email && [t('email'), site.email, `mailto:${site.email}`]].filter(Boolean) as [string, string, string][];
  return (
    <SiteShell>
      <h1 lang={lang} className="max-w-[18ch] text-5xl break-words sm:text-7xl">{page.title}</h1>
      {lang && <Notice className="mt-6 w-fit">{t('untranslated')}</Notice>}
      {page.slug === 'elaqe' && (contact.length ? <dl className="mt-10 max-w-3xl border-b border-line">{contact.map(([name, value, href]) => <div key={name} className="grid gap-x-6 border-t border-line py-4 text-xl sm:grid-cols-[9rem_1fr]"><dt className="text-muted">{name}</dt><dd className="font-medium break-words">{href ? <a href={href} className="underline underline-offset-4 hover:no-underline">{value}</a> : value}</dd></div>)}</dl> : <p className="mt-8 text-lg">{t('noContact')}</p>)}
      <div lang={lang} className="mt-10"><Prose text={page.body} /></div>
      <p className="mt-10 text-muted">{t('updated', { date: day(page.updatedAt) })}</p>
    </SiteShell>
  );
}
