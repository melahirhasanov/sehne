import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { StageScreenView } from '@/components/live/stage-screen';
import { getStageScreen } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('live'))('screen'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: PageProps<'/[locale]/tedbirler/[slug]/canli/ekran'>) {
  const { slug } = await params;
  const screen = await getStageScreen(slug);
  if (!screen) notFound();
  return <StageScreenView slug={slug} initial={screen} />;
}
