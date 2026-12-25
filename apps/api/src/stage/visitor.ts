import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { hmac } from '../tickets/codes.js';

const COOKIE = 'sv';
const YEAR = 365 * 86_400_000;

/** Girişsiz iştirakçının təsadüfi nömrəsi. Adla və ya hesabla bağlı deyil, yalnız iki dəfə səs verməyin qarşısını alır. */
export function visitorOf(request: Request, response: Response | null, secure: boolean): string | null {
  const value: unknown = request.cookies?.[COOKIE];
  if (typeof value === 'string' && /^[\w-]{22}$/.test(value)) return value;
  if (!response) return null;
  const fresh = randomBytes(16).toString('base64url');
  response.cookie(COOKIE, fresh, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: YEAR });
  return fresh;
}

/** Bazada kukinin özü yox, hər tədbir üçün ayrı izi qalır: adamın iki tədbirdəki sualını bir-birinə bağlamaq olmur. */
export const trace = (secret: string, scope: string, visitor: string) => hmac(secret, 'visitor', `${scope}:${visitor}`).toString('base64url').slice(0, 22);
