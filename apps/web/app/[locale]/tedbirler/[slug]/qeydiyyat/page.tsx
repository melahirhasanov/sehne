import type { EventOffer } from '@sehne/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { Checkout, NoSale } from '@/components/site/checkout';
import { SiteShell } from '@/components/site/site-shell';
import { Link } from '@/i18n/navigation';
import { getOffer } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

type Props = PageProps<'/[locale]/tedbirler/[slug]/qeydiyyat'>;
const inviteOf = async (searchParams: Props['searchParams']) => {
  const { devet } = await searchParams;
  return typeof devet === 'string' ? devet.slice(0, 64) : '';
};

/** Axtarışda tədbirin öz səhifəsi görünür, alış addımı yox. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, locale, t] = await Promise.all([params, getLocale(), getTranslations('tickets')]);
  const offer = await getOffer(slug, locale, await inviteOf(searchParams));
  return { title: offer ? `${t('title')}: ${offer.title}` : t('title'), robots: { index: false }, referrer: 'same-origin' };
}

function View({ offer, invite }: { offer: EventOffer; invite: string }) {
  const t = useTranslations('tickets');
  const dates = useDates();
  const locked = offer.mode === 'INVITE' && !offer.invited;
  return (
    <SiteShell>
      <Link href={`/tedbirler/${offer.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('back')}</Link>
      <h1 className="mt-4 text-5xl sm:text-6xl">{t('title')}</h1>
      <p className="mt-4 text-xl"><span className="font-semibold break-words">{offer.title}</span><br />{dates.range(offer.startsAt, offer.endsAt)}{offer.venue && `, ${offer.venue}`}</p>
      {locked ? <NoSale slug={offer.slug} title={t('inviteTitle')} text={t('inviteText')} /> : offer.types.length ? <Checkout offer={offer} invite={invite} /> : <NoSale slug={offer.slug} title={t('noTypes')} />}
    </SiteShell>
  );
}

export default async function Page({ params, searchParams }: Props) {
  const [{ slug }, locale, invite] = await Promise.all([params, getLocale(), inviteOf(searchParams)]);
  const offer = await getOffer(slug, locale, invite);
  if (!offer) notFound();
  return <View offer={offer} invite={invite} />;
}
