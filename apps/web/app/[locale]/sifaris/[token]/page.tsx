import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { OrderView } from '@/components/site/order-view';
import { SiteShell } from '@/components/site/site-shell';
import { privatePage } from '@/lib/private-page';
import { getOrder } from '@/lib/site-api';

export async function generateMetadata({ params }: PageProps<'/[locale]/sifaris/[token]'>): Promise<Metadata> {
  const [{ token }, locale, t] = await Promise.all([params, getLocale(), getTranslations('tickets.order')]);
  const order = await getOrder(token, locale);
  return privatePage(order ? t('title', { number: order.number }) : '');
}

export default async function Page({ params }: PageProps<'/[locale]/sifaris/[token]'>) {
  const [{ token }, locale] = await Promise.all([params, getLocale()]);
  const order = await getOrder(token, locale);
  if (!order) notFound();
  return <SiteShell><OrderView token={token} initial={order} /></SiteShell>;
}
