/** Şaquli ox üçün 0-dan başlayan yuvarlaq qiymətlər, qəpiklə. Ən azı 1 manat: boş qrafik də düz çəkilir. */
export function ticks(max: number): number[] {
  const raw = Math.max(max, 100) / 4;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(100, [1, 2, 2.5, 5, 10].map((item) => item * base).find((item) => item >= raw)!);
  return Array.from({ length: Math.ceil(Math.max(max, 100) / step) + 1 }, (_, index) => index * step);
}
