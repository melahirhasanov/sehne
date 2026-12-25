export * from './access.js';
export * from './account.js';
export * from './locale.js';
export * from './events.js';
export * from './tickets.js';
export * from './signing.js';
export * from './archive.js';
export * from './requests.js';
export * from './courses.js';
export * from './quiz.js';
import { z } from 'zod';

/** API-nin bütün xətaları bu formatdadır. */
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  database: z.enum(['up', 'down']),
  time: z.iso.datetime(),
});
export type Health = z.infer<typeof healthSchema>;

/** Pul bazada qəpiklə, tam ədəd kimi saxlanır. */
export function formatAzn(qepik: number): string {
  if (!Number.isSafeInteger(qepik)) throw new RangeError('Məbləğ tam qəpiklə verilməlidir');
  const sign = qepik < 0 ? '-' : '';
  const abs = Math.abs(qepik);
  const manat = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  const rest = abs % 100;
  return `${sign}${manat}${rest ? `,${String(rest).padStart(2, '0')}` : ''}\u00a0₼`;
}
export * from './room.js';
export * from './certificates.js';
export * from './stage.js';
export * from './meetings.js';
export * from './site.js';
export * from './course-site.js';
export * from './fees.js';
export * from './notices.js';
