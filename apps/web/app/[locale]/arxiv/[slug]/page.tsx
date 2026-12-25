import type { ArchivePageData } from '@sehne/shared';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { useLocale, useTranslations } from 'next-intl';
import { ArchivePhotos, ArchiveVideo } from '@/components/site/archive-media';
import { Prose } from '@/components/site/prose';
import { SiteShell } from '@/components/site/site-shell';
import { Notice } from '@/components/ui/notice';
import { Link } from '@/i18n/navigation';
import { pageMeta } from '@/lib/seo';
import { getArchivePage } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

type Props = PageProps<'/[locale]/arxiv/[slug]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const data = await getArchivePage(slug, locale);
  if (!data) return {};
  return pageMeta({ href: `/arxiv/${slug}`, locale, locales: data.locales, title: data.event.title, description: data.event.summary, image: `/og/${locale}/${slug}?v=${Date.parse(data.updatedAt)}` });
}

function View({ data }: { data: ArchivePageData }) {
  const t = useTranslations('archive');
  const eventText = useTranslations('event');
  const locale = useLocale();
  const dates = useDates();
  const { event, photos, videos, files } = data;
  const lang = data.locales.includes(locale) ? undefined : 'az';
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline';
  return (
    <SiteShell>
      <Link href="/arxiv" className={link}>{t('all')}</Link>
      <h1 lang={lang} className="mt-4 max-w-[18ch] text-5xl break-words sm:text-7xl">{event.title}</h1>
      <p className="mt-5 text-xl"><time dateTime={event.startsAt}>{dates.day(event.startsAt)}</time>, {event.type.name}{event.venue && `, ${event.venue}`}</p>
      {event.guests.length > 0 && <p className="text-lg text-muted">{event.guests.join(', ')}</p>}
      {lang && <Notice className="mt-5 w-fit">{eventText('untranslated')}</Notice>}
      {data.text && <div lang={lang} className="mt-6"><Prose text={data.text} /></div>}
      <Link href={`/tedbirler/${event.slug}`} className={`${link} mt-2`}>{t('event')}</Link>
      {photos.length > 0 && <section className="mt-10"><h2 className="mb-5 text-3xl sm:text-4xl">{t('photosTitle')}</h2><ArchivePhotos title={event.title} photos={photos} /></section>}
      {videos.length > 0 && <section className="mt-12"><h2 className="mb-2 text-3xl sm:text-4xl">{t('videosTitle')}</h2><p className="mb-5 text-muted">{t('playNote')}</p><ul className="grid gap-8 lg:grid-cols-2">{videos.map((video, index) => <li key={index}><ArchiveVideo video={video} /></li>)}</ul></section>}
      {files.length > 0 && (
        <section className="mt-12 max-w-3xl"><h2 className="mb-5 text-3xl sm:text-4xl">{t('filesTitle')}</h2>
          <ul className="border-b border-line">{files.map((file) => <li key={file.id} className="border-t border-line"><a href={`/api/v1/archive/files/${file.id}`} className="flex min-h-14 items-center gap-4 py-3 hover:bg-surface"><Download aria-hidden className="size-5 shrink-0" /><span className="min-w-0 flex-1 text-lg font-semibold break-words underline underline-offset-4">{file.title}</span><span className="nums shrink-0 text-muted">{t('download', { size: Math.max(0.1, file.size / 1_048_576).toFixed(1) })}</span></a></li>)}</ul>
        </section>
      )}
    </SiteShell>
  );
}

export default async function Page({ params }: Props) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const data = await getArchivePage(slug, locale);
  if (!data) notFound();
  return <View data={data} />;
}
