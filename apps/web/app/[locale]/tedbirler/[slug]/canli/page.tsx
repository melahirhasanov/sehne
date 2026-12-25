import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { StagePage } from '@/components/live/stage-page';
import { SiteShell } from '@/components/site/site-shell';
import { getStage } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('live'))('title'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: PageProps<'/[locale]/tedbirler/[slug]/canli'>) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const stage = await getStage(slug, locale);
  if (!stage) notFound();
  return <SiteShell><StagePage slug={slug} initial={stage} /></SiteShell>;
}
