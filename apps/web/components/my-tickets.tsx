'use client';

import type { MyOrder, MyTicket } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { QrCode } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useLabels } from '@/lib/use-labels';
import { Section } from './shell';
import { Button } from './ui/button';
import { Loadable } from './ui/loadable';
import { Empty } from './ui/table';

export function MyTickets() {
  const t = useTranslations('myTickets');
  const status = useTranslations('adminOrders.statuses');
  const { dateTime } = useLabels();
  const mine = useQuery({ queryKey: ['my-tickets'], queryFn: () => api<{ orders: MyOrder[]; tickets: MyTicket[] }>('/me/tickets') });
  return (
    <Section title={t('title')} text={t('text')}>
      <Loadable query={mine}>
        {({ orders, tickets }) => !orders.length && !tickets.length ? <div className="grid justify-items-start gap-4"><div className="w-full"><Empty title={t('empty')} text={t('emptyText')} /></div><Button asChild variant="secondary"><Link href="/tedbirler">{t('browse')}</Link></Button></div> : (
          <div className="grid gap-8">
            {tickets.length > 0 && (
              <ul className="border-t border-line">
                {tickets.map((ticket) => (
                  <li key={ticket.code} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
                    <div className="min-w-0"><p className="text-lg font-semibold break-words">{ticket.event}</p><p className="text-muted">{dateTime(ticket.startsAt)}, {ticket.type}, {ticket.holder}</p></div>
                    <Button asChild><Link href={`/bilet/${ticket.code}`}><QrCode aria-hidden className="size-5" />{t('open')}</Link></Button>
                  </li>
                ))}
              </ul>
            )}
            {orders.length > 0 && (
              <div>
                <h3 className="mb-2 text-xl">{t('orders')}</h3>
                <ul className="border-t border-line">{orders.map((order) => <li key={order.token} className="border-b border-line"><Link href={`/sifaris/${order.token}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 py-2 hover:underline"><span className="font-medium break-words">{order.event}</span><span className="nums text-muted">{order.number}, {t('count', { count: order.tickets })}, {status(order.status)}</span></Link></li>)}</ul>
              </div>
            )}
          </div>
        )}
      </Loadable>
    </Section>
  );
}
