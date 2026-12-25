import { fail } from '../common/fail.js';
import type { Tx } from '../tickets/stock.js';

export const slotFull = () => fail(409, 'SLOT_FULL', 'Bu vaxt indicə doldu. Başqa vaxt seç', { slotId: 'Başqa vaxt seç' });

/** Kilid sırası hər yerdə eynidir: bilet növü, vaxt, imza günü. */
export async function takeSlot(tx: Tx, slotId: string, quantity: number): Promise<boolean> {
  return (await tx.$executeRaw`UPDATE "SigningSlot" SET "taken" = "taken" + ${quantity} WHERE "id" = ${slotId}::uuid AND "taken" + ${quantity} <= "capacity"`) > 0;
}

export async function freeSlots(tx: Tx, slotIds: (string | null)[]) {
  const counts = new Map<string, number>();
  for (const id of slotIds) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, quantity] of [...counts].sort(([a], [b]) => a.localeCompare(b))) await tx.signingSlot.update({ where: { id }, data: { taken: { decrement: quantity } } });
}

/**
 * Hər vaxtın öz nömrə aralığı var, ona görə 15:00-a yazılan həmişə 15:30-a yazılandan kiçik nömrə alır.
 * Limit sonradan artırılıb və aralıq dolubsa, nömrə hamısından sonrakıdır. Verilmiş nömrə heç vaxt dəyişmir.
 */
export async function giveNumbers(tx: Tx, eventId: string, slotId: string, ticketIds: string[]) {
  await tx.$queryRaw`SELECT "eventId" FROM "SigningDay" WHERE "eventId" = ${eventId}::uuid FOR UPDATE`;
  const slots = await tx.signingSlot.findMany({ where: { eventId } });
  const rows = await tx.ticket.findMany({ where: { eventId, queueNumber: { not: null } }, select: { queueNumber: true } });
  const slot = slots.find((item) => item.id === slotId)!;
  const used = new Set(rows.map((row) => row.queueNumber!));
  let last = Math.max(...slots.map((item) => item.firstNumber + item.numbers - 1), ...used);
  let number = slot.firstNumber;
  for (const id of ticketIds) {
    while (used.has(number)) number++;
    if (number >= slot.firstNumber + slot.numbers) number = ++last;
    used.add(number);
    await tx.ticket.update({ where: { id }, data: { queueNumber: number } });
    if (number === last) number = slot.firstNumber;
  }
}
