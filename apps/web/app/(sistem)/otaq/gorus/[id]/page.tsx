import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { HostPage } from '@/components/meet/host-page';
import { meetingMessages } from '@/i18n/messages';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('meetingRoom');
export default async function Page({ params }: PageProps<'/otaq/gorus/[id]'>) {
  const [{ id }, messages] = await Promise.all([params, getMessages()]);
  const { room } = meetingMessages('az');
  return <NextIntlClientProvider messages={{ ...messages, room: { ...messages.room, ...room } }}><HostPage key={id} id={id} /></NextIntlClientProvider>;
}
