import type { Actor } from '../access/actor.js';
import type { Hall, Page, Prisma, PromoCode, Speaker, SpeakerPrivate, Venue } from '../generated/prisma/client.js';

export type TrashData = { type: 'guest'; row: Speaker; private: SpeakerPrivate | null } | { type: 'venue'; row: Venue; halls: Hall[] } | { type: 'promo'; row: PromoCode } | { type: 'page'; row: Page };

/** Silinən sətrin tam surəti. Silmə ilə eyni tranzaksiyada çağırılır. */
export async function toTrash(tx: Prisma.TransactionClient, actor: Actor, name: string, data: TrashData) {
  await tx.trashItem.create({ data: { type: data.type, name, author: actor.name, data: JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue } });
}
