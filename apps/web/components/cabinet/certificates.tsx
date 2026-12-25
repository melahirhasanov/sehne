'use client';

import type { MyCertificate } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { Section, useCurrentUser } from '../shell';
import { Loadable } from '../ui/loadable';

/** Hesabın və valideynin övladlarının sənədləri. Boşdursa, bölmə görünmür. */
export function MyCertificates() {
  const t = useTranslations('certs');
  const me = useCurrentUser();
  const { day } = useDates();
  const query = useQuery({ queryKey: ['my-certificates'], queryFn: () => api<MyCertificate[]>('/my/certificates') });
  if (query.data && !query.data.length) return null;
  return (
    <Section title={t('title')} text={t('text')}>
      <Loadable query={query}>{(rows) => <ul className="border-t border-line">{rows.map((row) => <li key={row.code} className="border-b border-line"><Link href={`/sertifikat/${row.code}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{row.title}</span><span className="text-muted">{t(`kinds.${row.kind}`)}{row.name !== me.name && `, ${row.name}`}, {day(row.issuedAt)}</span></span>{row.percent !== null && <span className="nums text-xl font-semibold">{row.percent}%</span>}</Link></li>)}</ul>}</Loadable>
    </Section>
  );
}
