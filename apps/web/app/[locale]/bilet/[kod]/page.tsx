import type { TicketView } from '@sehne/shared';
import { Award, Download, MessageCircleQuestion, Video } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { useLocale, useTranslations } from 'next-intl';
import { PrintButton } from '@/components/site/order-view';
import { MySigningBlock } from '@/components/site/my-signing';
import { SiteShell } from '@/components/site/site-shell';
import { Ticket3D } from '@/components/stage/ticket-3d';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Link } from '@/i18n/navigation';
import { privatePage } from '@/lib/private-page';
import { getTicket } from '@/lib/site-api';
import { useDates } from '@/lib/use-dates';

export async function generateMetadata({ params }: PageProps<'/[locale]/bilet/[kod]'>): Promise<Metadata> {
  const [{ kod }, locale, t] = await Promise.all([params, getLocale(), getTranslations('tickets.ticket')]);
  const ticket = await getTicket(kod, locale);
  return privatePage(ticket ? `${t('title')}: ${ticket.event.title}` : t('title'));
}

function View({ code, ticket }: { code: string; ticket: TicketView }) {
  const t = useTranslations('tickets.ticket');
  const locale = useLocale();
  const dates = useDates();
  const { event } = ticket;
  const usable = !ticket.cancelled && !event.cancelled;
  // Girişdən keçəndən sonra QR yox, növbə lazımdır: blok yuxarı qalxır.
  const queue = usable && ticket.signing && <div className="min-w-0 md:col-span-2 print:hidden"><MySigningBlock code={code} initial={ticket.signing} /></div>;
  const first = Boolean(ticket.checkedInAt) || (ticket.signing && ticket.signing.state !== 'WAITING');
  const rows = [
    [t('holder'), ticket.holder],
    [t('type'), [ticket.type, ticket.note].filter(Boolean).join('. ')],
    [t('when'), dates.range(event.startsAt, event.endsAt)],
    [t('where'), event.venue ? [event.venue, event.hall, event.address].filter(Boolean).join(', ') : t('online')],
    [t('order'), ticket.order],
  ];
  return (
    <SiteShell>
      {/* Girişdə telefonu açan kimi QR görünsün: təfərrüat ondan sonradır. */}
      <div className="mx-auto grid max-w-4xl gap-x-12 gap-y-6 md:grid-cols-[20rem_1fr]">
        <h1 className="text-4xl break-words sm:text-5xl md:col-span-2">{event.title}</h1>
        {(ticket.certificate || (usable && (ticket.room || ticket.live))) && (
          <div className="flex flex-wrap gap-3 md:col-span-2 print:hidden">
            {ticket.certificate && <Button asChild><Link href={`/sertifikat/${ticket.certificate}`}><Award aria-hidden className="size-5" />{t('certificate')}</Link></Button>}
            {usable && ticket.room && <Button asChild variant={ticket.certificate ? 'secondary' : 'primary'}><Link href={`/gorus/${code}`}><Video aria-hidden className="size-5" />{t('room')}</Link></Button>}
            {usable && ticket.live && <Button asChild variant="secondary"><Link href={`/tedbirler/${event.slug}/canli`}><MessageCircleQuestion aria-hidden className="size-5" />{t('live')}</Link></Button>}
          </div>
        )}
        {first && queue}
        <div className="grid content-start justify-items-start gap-4">
          {usable ? (
            <>
              {/* Skaner üçün həmişə ağ fonda qara: saytın rənglərindən asılı deyil. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- hazır SVG, emal lazım deyil */}
              <img src={ticket.qr} alt={t('qr')} width={320} height={320} className="aspect-square w-full max-w-80 bg-white" />
              {ticket.checkedInAt ? <Notice>{t('used', { date: `${dates.day(ticket.checkedInAt)}, ${dates.time(ticket.checkedInAt)}` })}</Notice> : <p className="text-lg font-semibold">{t('show')}</p>}
              <div className="flex flex-wrap gap-3 print:hidden"><Button asChild><a href={`/api/v1/tickets/${code}/pdf?lang=${locale}`}><Download aria-hidden className="size-5" />{t('pdf')}</a></Button><PrintButton /></div>
              <p className="text-muted print:hidden">{t('private')}</p>
            </>
          ) : <Notice tone="bad">{t('cancelled')}</Notice>}
          <Link href={`/tedbirler/${event.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline print:hidden">{t('event')}</Link>
        </div>
        <div className="grid content-start justify-items-start gap-4">
          <dl className="w-full border-b border-line">{rows.map(([name, value]) => <div key={name} className="grid gap-x-6 border-t border-line py-3 sm:grid-cols-[8rem_1fr]"><dt className="text-muted">{name}</dt><dd className="text-lg font-medium break-words">{value}</dd></div>)}</dl>
          {ticket.isDemo && <p>{t('demo')}</p>}
          {usable && <Ticket3D title={event.title} day={dates.day(event.startsAt)} holder={ticket.holder} type={ticket.type} qr={ticket.qr} />}
        </div>
        {!first && queue}
      </div>
    </SiteShell>
  );
}

export default async function Page({ params }: PageProps<'/[locale]/bilet/[kod]'>) {
  const [{ kod }, locale] = await Promise.all([params, getLocale()]);
  const ticket = await getTicket(kod, locale);
  if (!ticket) notFound();
  return <View code={kod} ticket={ticket} />;
}
