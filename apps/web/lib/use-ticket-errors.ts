import { useTranslations } from 'next-intl';
import { ApiFailure } from './api';

const KNOWN = ['SOLD_OUT', 'NOT_ON_SALE', 'WRONG_QUANTITY', 'BAD_PROMO', 'INVITE_ONLY', 'STILL_ON_SALE', 'NO_WAITLIST', 'ORDER_CLOSED', 'NOT_REFUNDABLE', 'REFUND_TOO_LATE', 'NOT_TRANSFERABLE', 'SLOT_FULL', 'SLOT_LOCKED', 'SLOT_CLOSED', 'ALREADY_CALLED', 'TOO_MANY_REQUESTS', 'NOT_FOUND', 'NETWORK'] as const;

/** API mətni azərbaycancadır, açıq sayt isə üç dildədir: xəta koduna görə tərcümə olunur. */
export function useTicketErrors() {
  const t = useTranslations('tickets.errors');
  return (error: unknown) => t((error instanceof ApiFailure && KNOWN.find((code) => code === error.code)) || 'UNKNOWN');
}
