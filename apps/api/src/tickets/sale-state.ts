import type { SaleState, SaleSummary } from '@sehne/shared';
import type { EventSales, TicketType } from '../generated/prisma/client.js';

type Dates = { endsAt: Date | null; status: string };

export function saleState(type: TicketType, event: Dates, now = new Date()): SaleState {
  if (event.status !== 'PUBLISHED' || !event.endsAt || event.endsAt <= now || (type.salesTo && type.salesTo <= now)) return 'ended';
  if (type.salesFrom && type.salesFrom > now) return 'soon';
  return type.taken >= type.quantity ? 'sold_out' : 'on';
}

/** Kartda və tədbir səhifəsində bir sətirlik satış məlumatı. Satış qurulmayıbsa və ya tədbir bitibsə, null. */
export function saleSummary(event: Dates & { sales: EventSales | null; ticketTypes: TicketType[] }): SaleSummary | null {
  const types = event.ticketTypes.filter((type) => type.active);
  if (!event.sales || !types.length || event.status !== 'PUBLISHED' || !event.endsAt || event.endsAt <= new Date()) return null;
  const states = types.map((type) => ({ type, state: saleState(type, event) }));
  const state = (['on', 'soon', 'sold_out', 'ended'] as const).find((value) => states.some((item) => item.state === value))!;
  const shown = states.filter((item) => item.state === state).map((item) => item.type);
  return {
    state: event.sales.mode === 'INVITE' && state !== 'ended' ? 'invite' : state,
    from: Math.min(...shown.map((type) => type.price)),
    left: shown.reduce((sum, type) => sum + Math.max(0, type.quantity - type.taken), 0),
  };
}
