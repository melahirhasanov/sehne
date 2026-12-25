import { slugify } from '@sehne/shared';
import { fail } from '../common/fail.js';
import { Prisma } from '../generated/prisma/client.js';

/** Boş ünvan tapır: imza-gunu, imza-gunu-2, imza-gunu-3... */
export async function freeSlug(source: string, fallback: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
  const base = slugify(source) || fallback;
  for (let number = 1; number < 100; number++) {
    const slug = number === 1 ? base : `${base}-${number}`;
    if (!(await taken(slug))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Bazanın unikal və xarici açar xətalarını anlaşıqlı cavaba çevirir. */
export function explain(messages: { unique?: [field: string, message: string]; reference?: string }) {
  return (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002' && messages.unique) throw fail(409, 'ALREADY_EXISTS', messages.unique[1], { [messages.unique[0]]: messages.unique[1] });
      if (error.code === 'P2003' && messages.reference) throw fail(409, 'IN_USE', messages.reference);
    }
    throw error;
  };
}
