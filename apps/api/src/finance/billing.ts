/** Aylıq haqqın hesabı. Bazaya toxunmur, məbləğlər qəpiklədir. */
const DAY = 86_400_000;
const HOUR4 = 4 * 3_600_000;
export const bakuDate = (at: Date) => new Date(at.getTime() + HOUR4).toISOString().slice(0, 10);
export const monthOf = (at: Date) => bakuDate(at).slice(0, 7);
export const monthRange = (month: string) => {
  const from = new Date(`${month}-01T00:00:00+04:00`);
  const [year, index] = month.split('-').map(Number) as [number, number];
  return { from, to: new Date(Date.UTC(year, index, 1) - HOUR4) };
};

/**
 * Ay tam keçilmirsə (qrup ayın ortasında başlayıb, bitib və ya şagird sonradan qoşulub), haqq dərslərə görə azalır.
 * Tam ay: hər həftəlik dərs üçün ən azı 4 dərs.
 */
export function monthAmount(fee: number, ownLessons: number, weeklyLessons: number, monthLessons: number): number {
  const full = Math.max(weeklyLessons * 4, monthLessons);
  if (!ownLessons || !full) return 0;
  return Math.round((fee * Math.min(1, ownLessons / full)) / 10) * 10;
}

/** Son gün keçibsə, 5 gün verilir. Kurs hələ başlamayıbsa, başladığı gün. */
export function dueDay(month: string, feeDay: number, today: string, startsOn: string): string {
  const due = `${month}-${String(feeDay).padStart(2, '0')}`;
  const later = due < today ? new Date(Date.parse(today) + 5 * DAY).toISOString().slice(0, 10) : due;
  return later < startsOn ? startsOn : later;
}
