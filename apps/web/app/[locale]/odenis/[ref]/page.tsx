import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { DemoBank } from '@/components/site/demo-bank';
import { SiteShell } from '@/components/site/site-shell';
import { privatePage } from '@/lib/private-page';
import { getDemoPayment } from '@/lib/site-api';

export const generateMetadata = async (): Promise<Metadata> => privatePage((await getTranslations('tickets.bank'))('title'));

export default async function Page({ params }: PageProps<'/[locale]/odenis/[ref]'>) {
  const [{ ref }, locale] = await Promise.all([params, getLocale()]);
  const payment = await getDemoPayment(ref, locale);
  if (!payment) notFound();
  return <SiteShell><div className="mx-auto max-w-xl"><DemoBank key={ref} reference={ref} payment={payment} /></div></SiteShell>;
}
