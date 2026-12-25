import type { CertificateView } from '@sehne/shared';
import { BadgeCheck, CircleX, Download } from 'lucide-react';
import type { Metadata } from 'next';
import { useLocale, useTranslations } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { CertificateLookup } from '@/components/site/certificate-lookup';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { privatePage } from '@/lib/private-page';
import { getCertificate } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

export async function generateMetadata({ params }: PageProps<'/[locale]/sertifikat/[kod]'>): Promise<Metadata> {
  const [{ kod }, locale, t] = await Promise.all([params, getLocale(), getTranslations('certificate')]);
  const item = await getCertificate(kod, locale);
  return privatePage(item ? `${t(`kinds.${item.kind}`)}: ${item.name}` : t('verify'));
}

function View({ item }: { item: CertificateView }) {
  const t = useTranslations('certificate');
  const locale = useLocale();
  const { day } = useDates();
  const single = day(item.from) === day(item.to);
  const rows = [
    [item.kind === 'EVENT' ? t('event') : t('course'), item.title],
    [single ? t('date') : t('period'), single ? day(item.from) : `${day(item.from)} – ${day(item.to)}`],
    item.hours !== null && [t('hours'), String(item.hours)],
    item.percent !== null && [t('result'), `${item.percent}%`],
    [t('issued'), day(item.issuedAt)],
    [t('number'), item.code],
  ].filter(Boolean) as [string, string][];
  return (
    <article className="mx-auto max-w-4xl">
      <p className={`flex items-start gap-3 text-lg font-semibold ${item.revoked ? 'text-bad' : 'text-good'}`}>{item.revoked ? <CircleX aria-hidden className="mt-0.5 size-6 shrink-0" /> : <BadgeCheck aria-hidden className="mt-0.5 size-6 shrink-0" />}{item.revoked ? t('revoked', { date: day(item.revoked) }) : t('valid')}</p>
      <h1 className="mt-6 text-5xl break-words sm:text-7xl">{item.name}</h1>
      <p className="mt-3 text-xl">{t(`kinds.${item.kind}`)}</p>
      <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-[1fr_12rem]">
        <dl className="border-b border-line">{rows.map(([name, value]) => <div key={name} className="grid gap-x-6 border-t border-line py-3 sm:grid-cols-[9rem_1fr]"><dt className="text-muted">{name}</dt><dd className="nums text-lg font-medium break-words">{value}</dd></div>)}</dl>
        {/* eslint-disable-next-line @next/next/no-img-element -- hazır SVG, emal lazım deyil */}
        <img src={item.qr} alt={t('qr')} width={192} height={192} className="size-48 bg-white" />
      </div>
      {!item.revoked && <Button asChild className="mt-8 print:hidden"><a href={`/api/v1/certificates/${item.code}/file.pdf?lang=${locale}`}><Download aria-hidden className="size-5" />{t('pdf')}</a></Button>}
    </article>
  );
}

export default async function Page({ params }: PageProps<'/[locale]/sertifikat/[kod]'>) {
  const [{ kod }, locale, t] = await Promise.all([params, getLocale(), getTranslations('certificate')]);
  const item = await getCertificate(kod, locale);
  // Yoxlayan adam ümumi 404 yox, aydın cavab almalıdır.
  if (!item) return <SiteShell><h1 className="text-5xl sm:text-7xl">{t('verify')}</h1><Notice tone="bad" className="mt-6 w-fit">{t('missing')}</Notice><CertificateLookup /></SiteShell>;
  return <SiteShell><View item={item} /></SiteShell>;
}
