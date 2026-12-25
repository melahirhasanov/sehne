'use client';

import type { SearchHit } from '@sehne/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { Button } from '../ui/button';
import { Modal } from '../ui/confirm';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';

/** Tədbir, istifadəçi, sifariş, kurs, qonaq və müraciət bir yerdə. Ctrl+K hər admin səhifəsində açır. */
export function AdminSearch() {
  const t = useTranslations('adminSearch');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);
  const text = q.trim();
  const query = useQuery({ queryKey: ['admin-search', text], queryFn: () => api<SearchHit[]>(`/admin/search?${new URLSearchParams({ q: text })}`), enabled: open && text.length > 1, placeholderData: keepPreviousData, staleTime: 0 });
  const rows = text.length > 1 ? query.data : undefined;
  return (
    <Modal trigger={<Button variant="quiet"><Search aria-hidden className="size-5" />{t('open')}</Button>} title={t('open')} text={t('text')} open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQ(''); }}>
      <Field label={t('label')} type="search" autoFocus autoComplete="off" maxLength={80} value={q} onChange={(event) => setQ(event.target.value)} />
      {query.isError && <Notice tone="bad">{messageOf(query.error)}</Notice>}
      <p role="status" className="text-muted">{rows && t('found', { count: rows.length })}</p>
      {rows && rows.length > 0 && <ul className="border-t border-line">{rows.map((row) => <li key={row.href} className="border-b border-line"><Link href={row.href} onClick={() => { setOpen(false); setQ(''); }} className="block py-3 hover:underline"><span className="block font-semibold break-words">{row.title}</span><span className="text-muted">{t(`types.${row.type}`)}{row.note && `, ${row.note}`}</span></Link></li>)}</ul>}
    </Modal>
  );
}
