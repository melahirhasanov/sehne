import type { ScheduleRuleInput } from '@sehne/shared';
import type { Prisma } from '../generated/prisma/client.js';

const DAY = 86_400_000;
const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+04:00`);

/** Cədvəldən dərs vaxtları. Bakıda yay vaxtı yoxdur, fərq həmişə 4 saatdır. */
export function lessonSlots(rules: readonly ScheduleRuleInput[], from: string, to: string) {
  const slots: { startsAt: Date; endsAt: Date; place: string; link: string }[] = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY) {
    const day = new Date(time).toISOString().slice(0, 10);
    const weekday = new Date(time).getUTCDay() || 7;
    for (const rule of rules) if (rule.weekday === weekday) slots.push({ startsAt: at(day, rule.start), endsAt: at(day, rule.end), place: rule.place, link: rule.link });
  }
  return slots;
}

/**
 * Gələcək dərsləri cədvələ uyğunlaşdırır. Keçmiş dərslərə və müəllimin toxunduğu dərslərə (mövzu, material, köçürmə) dəyilmir.
 * Yeni cədvələ uyğun gəlməyən, amma saxlanan dərslərin sayını qaytarır.
 */
export async function syncLessons(tx: Prisma.TransactionClient, group: { id: string; startsOn: string; endsOn: string; archived: boolean }, rules: readonly ScheduleRuleInput[], now = new Date()): Promise<number> {
  if (group.archived) return 0;
  await tx.lesson.deleteMany({ where: { groupId: group.id, startsAt: { gt: now }, slotAt: { not: null }, edited: false, attendance: { none: {} }, materials: { none: {} } } });
  const today = new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
  const slots = lessonSlots(rules, group.startsOn > today ? group.startsOn : today, group.endsOn).filter((slot) => slot.startsAt > now);
  const left = await tx.lesson.findMany({ where: { groupId: group.id }, select: { slotAt: true, startsAt: true } });
  const taken = new Set(left.flatMap((lesson) => [lesson.slotAt?.getTime(), lesson.startsAt.getTime()]));
  await tx.lesson.createMany({ data: slots.filter((slot) => !taken.has(slot.startsAt.getTime())).map((slot) => ({ ...slot, groupId: group.id, slotAt: slot.startsAt })), skipDuplicates: true });
  const planned = new Set(slots.map((slot) => slot.startsAt.getTime()));
  return left.filter((lesson) => lesson.slotAt && lesson.startsAt > now && !planned.has(lesson.slotAt.getTime())).length;
}
