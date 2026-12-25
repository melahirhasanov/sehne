import { LIVE_AFTER_HOURS } from '@sehne/shared';
import type { Event } from '../generated/prisma/client.js';

/** Sual və səsvermə tədbirdən əvvəl də, bitəndən bir az sonra da açıq ola bilər. */
export const stageOpen = (event: Pick<Event, 'status' | 'endsAt'>, now = Date.now()) => event.status === 'PUBLISHED' && event.endsAt !== null && event.endsAt.getTime() + LIVE_AFTER_HOURS * 3_600_000 > now;
