import type { Paged } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button } from '../ui/button';

/** Linklərdir, düymə yox: axtarış sistemləri də növbəti səhifəni tapır. */
export function PageLinks({ data, href }: { data: Paged<unknown>; href: (page: number) => string }) {
  const t = useTranslations('pages');
  const pages = Math.ceil(data.total / data.pageSize);
  if (pages <= 1) return null;
  return (
    <nav aria-label={t('label')} className="mt-8 flex flex-wrap items-center gap-4">
      {data.page > 1 && <Button asChild variant="secondary"><Link href={href(Math.min(data.page - 1, pages))} rel="prev">{t('previous')}</Link></Button>}
      <span className="nums">{t('of', { page: data.page, pages })}</span>
      {data.page < pages && <Button asChild variant="secondary"><Link href={href(data.page + 1)} rel="next">{t('next')}</Link></Button>}
    </nav>
  );
}
