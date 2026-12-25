import { DEMO_CARDS, type DemoScenario } from '@sehne/shared';

export const groupDigits = (value: string) => value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})(?=.)/g, '$1 ');
export const expiryText = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};
/** Yalnız sınaq kartları tanınır. Başqa nömrə heç yerə göndərilmir. */
export const scenarioOf = (number: string): DemoScenario | null => DEMO_CARDS.find((card) => card.number === number.replace(/\s/g, ''))?.scenario ?? null;
export function isLiveExpiry(value: string, today: Date): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d\d)$/.exec(value);
  return match !== null && (2000 + Number(match[2])) * 12 + Number(match[1]) >= today.getFullYear() * 12 + today.getMonth() + 1;
}
