import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { GuestPage } from '@/components/meet/guest-page';
import { meetingMessages } from '@/i18n/messages';
import { privatePage } from '@/lib/private-page';
import { getMeeting } from '@/lib/site-api';

type Props = PageProps<'/[locale]/gorus/[kod]'>;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ kod }, locale, t] = await Promise.all([params, getLocale(), getTranslations('meet')]);
  return privatePage((await getMeeting(kod, locale))?.title ?? t('title'));
}

export default async function Page({ params }: Props) {
  const [{ kod }, locale] = await Promise.all([params, getLocale()]);
  const meeting = await getMeeting(kod, locale);
  if (!meeting) notFound();
  return <NextIntlClientProvider messages={meetingMessages(locale)}><GuestPage key={kod} code={kod} initial={meeting} /></NextIntlClientProvider>;
}
