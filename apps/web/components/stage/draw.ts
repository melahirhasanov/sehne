type Measure = (text: string) => number;

/** Mətni sətirlərə bölür. Tək söz sığmasa, sözün özü bölünür. */
export function wrapWords(text: string, max: number, lines: number, measure: Measure): string[] {
  const out: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) <= max) {
      line += ` ${word}`;
      continue;
    }
    if (line) out.push(line);
    while (measure(word) > max && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && measure(word.slice(0, cut)) > max) cut--;
      out.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  let last = out[lines - 1]!;
  while (last && measure(`${last}...`) > max) last = last.slice(0, -1).trimEnd();
  return [...out.slice(0, lines - 1), `${last}...`];
}

export type Face = 'display' | 'body';
/** Saytın öz şriftləri. Canvas CSS dəyişənini oxumur, ona görə hesablanmış ad götürülür. */
const family = (face: Face) => getComputedStyle(document.documentElement).getPropertyValue(`--${face}`).trim() || 'serif';

export function setFont(context: CanvasRenderingContext2D, face: Face, size: number, weight: number) {
  if (face === 'display') context.fontStretch = 'extra-condensed';
  else context.fontStretch = 'normal';
  context.letterSpacing = face === 'display' ? `${-size * 0.02}px` : '0px';
  context.font = `${weight} ${size}px ${family(face)}`;
}

/** Şrift hələ yüklənməyibsə, canvas başqa şriftlə çəkər və sonra özü yenilənməz. */
export const loadFonts = (text: string) => Promise.all([document.fonts.load(`800 40px ${family('display')}`, text), document.fonts.load(`600 40px ${family('body')}`, text)]).catch(() => undefined);

export function drawLines(context: CanvasRenderingContext2D, lines: string[], x: number, y: number, step: number): number {
  lines.forEach((line, index) => context.fillText(line, x, y + index * step));
  return y + lines.length * step;
}

/** Yazı qutuya sığana qədər ölçünü kiçildir. */
export function fitText(context: CanvasRenderingContext2D, text: string, { width, height, from, to, face, weight, leading }: { width: number; height: number; from: number; to: number; face: Face; weight: number; leading: number }) {
  for (let size = from; ; size -= 4) {
    setFont(context, face, size, weight);
    const count = Math.floor(height / (size * leading));
    const lines = wrapWords(text, width, 99, (item) => context.measureText(item).width);
    const whole = text.split(/\s+/).every((word) => context.measureText(word).width <= width);
    if ((lines.length <= count && whole) || size <= to) return { size, lines: wrapWords(text, width, Math.max(1, count), (item) => context.measureText(item).width) };
  }
}

export const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });

export function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const [w, h] = [width / scale, height / scale];
  context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, x, y, width, height);
}
