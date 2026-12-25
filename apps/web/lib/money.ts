/** "15,50" -> 1550 qəpik. Yanlış yazı NaN verir ki, forma "Məbləği yaz" desin. */
export function parseAzn(text: string): number {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  return /^\d{1,7}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : Number.NaN;
}
export const aznText = (qepik: number) => (Number.isFinite(qepik) ? (qepik % 100 ? (qepik / 100).toFixed(2).replace('.', ',') : String(qepik / 100)) : '');
