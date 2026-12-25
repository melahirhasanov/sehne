import { fileURLToPath } from 'node:url';
import { type CertificateKind, type Locale, TIME_ZONE } from '@sehne/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const font = (name: string) => fileURLToPath(new URL(`../../assets/${name}.ttf`, import.meta.url));
const INK = '#1d0808';
const WINE = '#7d0f16';
const DEEP = '#4d070d';
const CREAM = '#fff1e6';
const PAPER = '#fdf6ec';
const GOLD = '#d9a94e';

type Words = Record<CertificateKind, { title: string; line: string }> & { given: string; date: string; hours: (n: number) => string; score: string; length: string; issued: string; check: string };
const WORDS: Record<Locale, Words> = {
  az: {
    EVENT: { title: 'İştirak sertifikatı', line: 'tədbirində iştirak edib' }, COURSE: { title: 'Sertifikat', line: 'kursunu uğurla bitirib' }, DIPLOMA: { title: 'Diplom', line: 'kursunu yüksək nəticə ilə bitirib' },
    given: 'Bu sənəd təsdiq edir ki,', date: 'Tarix', hours: (n) => `${n} saat`, score: 'Nəticə', length: 'Dərs', issued: 'Verilib', check: 'Sənədi yoxla',
  },
  ru: {
    EVENT: { title: 'Сертификат участника', line: 'посещение мероприятия подтверждено' }, COURSE: { title: 'Сертификат', line: 'курс успешно окончен' }, DIPLOMA: { title: 'Диплом', line: 'курс окончен с высоким результатом' },
    given: 'Настоящий документ выдан', date: 'Дата', hours: (n) => `${n} ч`, score: 'Результат', length: 'Занятия', issued: 'Выдан', check: 'Проверить документ',
  },
  en: {
    EVENT: { title: 'Certificate of attendance', line: 'attendance confirmed' }, COURSE: { title: 'Certificate', line: 'course completed successfully' }, DIPLOMA: { title: 'Diploma', line: 'course completed with distinction' },
    given: 'This document is awarded to', date: 'Date', hours: (n) => `${n} hours`, score: 'Result', length: 'Lessons', issued: 'Issued', check: 'Verify this document',
  },
};

const day = (iso: string, locale: Locale) => new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
export const period = (from: string, to: string, locale: Locale) => (day(from, locale) === day(to, locale) ? day(from, locale) : `${day(from, locale)} – ${day(to, locale)}`);

export type CertificateSheet = { kind: CertificateKind; code: string; name: string; title: string; from: string; to: string; hours: number | null; percent: number | null; issuedAt: string; signer: { name: string; role: string }; url: string; locale: Locale; revoked: boolean };

/** A4, uzununa. Üç sənəd bir ailədəndir: tədbir bilet kimi kəsikli, sertifikat pərdə zolaqlı, diplom açılmış pərdədir. */
export function certificatePdf(sheet: CertificateSheet): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `${WORDS[sheet.locale][sheet.kind].title}, ${sheet.name}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    doc.registerFont('title', font('ticket-title')).registerFont('text', font('ticket-text'));
    draw(doc, sheet);
    doc.end();
  });
}

/** Pərdənin qatları. */
function curtain(doc: PDFKit.PDFDocument, x: number, y: number, width: number, height: number, folds: number) {
  const step = width / folds;
  for (let index = 0; index < folds; index++) {
    const left = x + index * step;
    const paint = doc.linearGradient(left, 0, left + step, 0);
    paint.stop(0, DEEP).stop(0.45, '#9c1a22').stop(1, DEEP);
    doc.rect(left, y, step + 0.4, height).fill(paint);
  }
}

/** Uzun mətn qutuya sığana qədər kiçilir. */
function fit(doc: PDFKit.PDFDocument, value: string, sizes: number[], width: number, height: number) {
  for (const size of sizes) if (doc.fontSize(size).heightOfString(value, { width, lineGap: -size * 0.12 }) <= height && value.split(/\s+/).every((word) => doc.widthOfString(word) <= width)) return size;
  return sizes.at(-1)!;
}

function draw(doc: PDFKit.PDFDocument, sheet: CertificateSheet) {
  const { width, height } = doc.page;
  const t = WORDS[sheet.locale];
  const dark = sheet.kind === 'DIPLOMA';
  const [ink, soft, accent] = dark ? [CREAM, '#f0cfc0', GOLD] : [INK, '#6b4b4b', WINE];
  let [left, right] = [64, 64];

  if (dark) {
    doc.rect(0, 0, width, height).fill('#5d0a11');
    curtain(doc, 0, 0, 74, height, 4);
    curtain(doc, width - 74, 0, 74, height, 4);
    [left, right] = [116, 116];
    doc.lineWidth(1.4).strokeColor(GOLD).rect(92, 26, width - 184, height - 52).stroke();
  } else {
    doc.rect(0, 0, width, height).fill(PAPER);
    if (sheet.kind === 'EVENT') {
      // Biletin qoparılan hissəsi
      doc.rect(0, 0, 150, height).fill(WINE);
      doc.fillColor(PAPER);
      for (let y = 14; y < height; y += 27) doc.circle(150, y, 7);
      doc.fill();
      left = 200;
      doc.save().rotate(-90, { origin: [75, height / 2] });
      doc.font('title').fontSize(46).fillColor(CREAM).text('Səhnə', 75 - 200, height / 2 - 30, { width: 400, align: 'center', lineBreak: false });
      doc.restore();
    } else curtain(doc, 0, 0, width, 58, 34);
  }

  const inner = width - left - right;
  let y = sheet.kind === 'EVENT' ? 58 : dark ? 56 : 86;
  doc.font('title').fillColor(accent);
  const heading = fit(doc, t[sheet.kind].title, [62, 54, 46, 40], inner, 70);
  doc.fontSize(heading).text(t[sheet.kind].title, left, y, { width: inner, lineBreak: false });
  y += heading * 1.12 + 14;
  doc.font('text').fontSize(13).fillColor(soft).text(t.given, left, y, { width: inner });
  y += 24;
  doc.font('title').fillColor(ink);
  const name = fit(doc, sheet.name, [48, 42, 36, 30, 24], inner, 104);
  doc.fontSize(name).text(sheet.name, left, y, { width: inner, height: 110, ellipsis: true, lineGap: -name * 0.12 });
  y = doc.y + 12;
  // Azərbaycanca cümlə davam edir: "«Kurs» kursunu bitirib". Rusca və ingiliscə ayrıca sətirdir.
  doc.font('text').fillColor(ink);
  const title = sheet.locale === 'en' ? `“${sheet.title}”` : `«${sheet.title}»`;
  const size = fit(doc, title, [21, 18, 16, 14], inner, 58);
  doc.fontSize(size).text(title, left, y, { width: inner, height: 60, ellipsis: true });
  doc.fontSize(14).fillColor(soft).text(t[sheet.kind].line, left, doc.y + 5, { width: inner });

  const facts: [string, string][] = [[t.date, period(sheet.from, sheet.to, sheet.locale)]];
  if (sheet.hours) facts.push([t.length, t.hours(sheet.hours)]);
  if (sheet.percent !== null) facts.push([t.score, `${sheet.percent}%`]);
  const row = height - 212;
  let x = left;
  for (const [label, value] of facts) {
    doc.font('text').fontSize(10).fillColor(soft).text(label, x, row, { lineBreak: false });
    doc.fontSize(14).fillColor(ink).text(value, x, row + 15, { lineBreak: false });
    x += Math.max(doc.widthOfString(value), 70) + 34;
  }

  const bottom = height - (dark ? 58 : 48);
  const qr = 92;
  const box = width - right - qr;
  // QR həmişə tünd nöqtə, açıq fondur: bordo diplomda da telefon oxuyur.
  const { modules } = QRCode.create(sheet.url, { errorCorrectionLevel: 'M' });
  const cell = qr / modules.size;
  doc.rect(box - 8, bottom - qr - 8, qr + 16, qr + 16).fill('#ffffff');
  doc.fillColor('#000000');
  for (let line = 0; line < modules.size; line++) for (let column = 0; column < modules.size; column++) if (modules.get(line, column)) doc.rect(box + column * cell, bottom - qr + line * cell, cell + 0.05, cell + 0.05);
  doc.fill();
  doc.font('text').fontSize(9).fillColor(soft).text(t.check, box - 214, bottom - 40, { width: 192, align: 'right' });
  doc.fontSize(12).fillColor(ink).text(sheet.code, box - 214, bottom - 27, { width: 192, align: 'right', lineBreak: false });
  doc.fontSize(9).fillColor(soft).text(`${t.issued}: ${day(sheet.issuedAt, sheet.locale)}`, box - 214, bottom - 9, { width: 192, align: 'right' });

  if (sheet.signer.name) {
    doc.moveTo(left, bottom - 34).lineTo(left + 210, bottom - 34).lineWidth(0.8).strokeColor(accent).stroke();
    doc.fontSize(12).fillColor(ink).text(sheet.signer.name, left, bottom - 27, { width: 210, height: 15, ellipsis: true });
    doc.fontSize(9).fillColor(soft).text(sheet.signer.role, left, bottom - 9, { width: 210, height: 12, ellipsis: true });
  }
}
