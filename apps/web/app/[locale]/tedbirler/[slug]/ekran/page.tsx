import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { SigningScreenView } from '@/components/site/signing-screen';
import { getSigningScreen } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('signing'))('screen'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: PageProps<'/[locale]/tedbirler/[slug]/ekran'>) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const screen = await getSigningScreen(slug, locale);
  if (!screen) notFound();
  return <SigningScreenView slug={slug} initial={screen} />;
}
