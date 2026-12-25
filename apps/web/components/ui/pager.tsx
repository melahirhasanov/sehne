import type { Paged } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { Button } from './button';

export function Pager({ data, onPage }: { data: Paged<unknown>; onPage: (page: number) => void }) {
  const t = useTranslations('common');
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (pages === 1 && data.page === 1) return null;
  return (
    <nav aria-label={t('pages')} className="mt-6 flex flex-wrap items-center gap-4">
      <Button variant="secondary" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>{t('previous')}</Button>
      <span className="nums">{t('pageOf', { page: data.page, pages })}</span>
      <Button variant="secondary" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>{t('next')}</Button>
    </nav>
  );
}
