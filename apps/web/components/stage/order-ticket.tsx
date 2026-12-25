'use client';

import type { TicketView } from '@sehne/shared';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { Ticket3D } from './ticket-3d';

/** Alışdan sonra birinci bilet. QR gəlməsə də ad və tarix görünür, biletin öz səhifəsi ayrıca linkdir. */
export function OrderTicket({ code, title, startsAt, holder, type }: { code: string; title: string; startsAt: string; holder: string; type: string }) {
  const locale = useLocale();
  const dates = useDates();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void api<TicketView>(`/tickets/${code}?lang=${locale}`).then((ticket) => { if (!gone) setQr(ticket.qr); }, () => undefined);
    return () => { gone = true; };
  }, [code, locale]);
  return <Ticket3D title={title} day={dates.day(startsAt)} holder={holder} type={type} qr={qr} />;
}
