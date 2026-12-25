import type { ArchiveCard } from '@sehne/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { LinkPending } from '@/components/site/link-pending';
import { PageLinks } from '@/components/site/page-links';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Picture } from '@/components/ui/picture';
import { Link } from '@/i18n/navigation';
import { pageMeta } from '@/lib/seo';
import { getArchive } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

type Props = PageProps<'/[locale]/arxiv'>;
/** Ünvandakı yanlış dəyər səhifəni sındırmır, nəzərə alınmır. */
const read = async (searchParams: Props['searchParams']) => {
  const { year, page } = await searchParams;
  const whole = (value: unknown, min: number, max: number) => (typeof value === 'string' && /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max ? Number(value) : undefined);
  return { year: whole(year, 2000, 2200), page: whole(page, 1, 100_000) ?? 1 };
};
const hrefOf = (year: number | undefined, page = 1) => {
  const query = new URLSearchParams({ ...(year && { year: String(year) }), ...(page > 1 && { page: String(page) }) }).toString();
  return `/arxiv${query && `?${query}`}`;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [t, locale, { year, page }] = await Promise.all([getTranslations('archive'), getLocale(), read(searchParams)]);
  return pageMeta({ href: hrefOf(year, page), locale, title: year ? `${t('title')} ${year}` : t('title'), description: t('description') });
}

function Rows({ items }: { items: ArchiveCard[] }) {
  const t = useTranslations('archive');
  const dates = useDates();
  return (
    <ol className="border-b border-line">
      {items.map((item) => (
        <li key={item.slug} className="group relative grid items-center gap-x-8 gap-y-3 border-t border-line py-5 hover:bg-surface sm:grid-cols-[14rem_1fr]">
          {item.image ? <Picture image={item.image} alt="" sizes="(min-width: 640px) 14rem, 100vw" className="aspect-[3/2] w-full object-cover" /> : <span aria-hidden className="hidden aspect-[3/2] bg-surface sm:block" />}
          <div className="min-w-0 sm:pr-4">
            <h2 className="text-3xl break-words sm:text-4xl"><Link href={`/arxiv/${item.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2">{item.title}<LinkPending /></Link></h2>
            <p className="mt-2"><time dateTime={item.startsAt}>{dates.day(item.startsAt)}</time>, {item.type.name}{item.venue && `, ${item.venue}`}</p>
            {item.guests.length > 0 && <p className="text-muted">{item.guests.join(', ')}</p>}
            <p className="mt-1 font-semibold">{(['photos', 'videos', 'files'] as const).filter((key) => item.counts[key]).map((key) => t(key, { count: item.counts[key] })).join(', ')}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default async function ArchivePage({ searchParams }: Props) {
  const [t, locale, { year, page }] = await Promise.all([getTranslations('archive'), getLocale(), read(searchParams)]);
  const data = await getArchive({ lang: locale, year, page });
  return (
    <SiteShell>
      <h1 className="text-5xl sm:text-7xl">{t('title')}</h1>
      <p className="mt-4 max-w-[60ch] text-xl">{t('description')}</p>
      {data.years.length > 1 && (
        <nav aria-label={t('years')} className="mt-8"><ul className="flex flex-wrap gap-x-6 text-lg">
          {[undefined, ...data.years].map((item) => <li key={item ?? 'all'}><Link href={hrefOf(item)} scroll={false} aria-current={item === year ? 'true' : undefined} className="nums inline-flex min-h-11 items-center border-b-3 border-transparent hover:underline aria-[current=true]:border-accent aria-[current=true]:font-bold">{item ?? t('allYears')}</Link></li>)}
        </ul></nav>
      )}
      <div className="mt-8">
        {data.items.length ? <Rows items={data.items} /> : <div className="border-t border-line py-10"><h2 className="text-3xl">{t(data.years.length ? 'emptyYear' : 'empty')}</h2><Button asChild variant="secondary" className="mt-6"><Link href={data.years.length ? '/arxiv' : '/tedbirler'}>{t(data.years.length ? 'all' : 'toEvents')}</Link></Button></div>}
      </div>
      <PageLinks data={data} href={(next) => hrefOf(year, next)} />
    </SiteShell>
  );
}
