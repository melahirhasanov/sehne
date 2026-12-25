import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { StaticPage } from '@/components/site/static-page';
import { pageMeta } from '@/lib/seo';
import { getPage } from '@/lib/site-api';

type Props = PageProps<'/[locale]/[...rest]'>;
/** Adminin yaratdığı səhifə bir hissəli ünvandadır, qalan hər şey 404-dür. */
async function load({ params }: Props) {
  const [{ rest }, locale] = await Promise.all([params, getLocale()]);
  return { locale, page: rest.length === 1 ? await getPage(rest[0]!, locale) : null };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, page } = await load(props);
  if (!page) return {};
  return pageMeta({ href: `/${page.slug}`, locale, locales: page.translated ? undefined : ['az'], title: page.title, description: page.body.replace(/^(## |- )/gm, '').slice(0, 160) });
}

export default async function Page(props: Props) {
  const { page } = await load(props);
  if (!page) notFound();
  return <StaticPage page={page} />;
}
