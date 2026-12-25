import { fileURLToPath } from 'node:url';
import { type Locale, TIME_ZONE } from '@sehne/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const font = (name: string) => fileURLToPath(new URL(`../../assets/${name}.ttf`, import.meta.url));
const WORDS = {
  az: { holder: 'İştirakçı', type: 'Bilet', when: 'Vaxt', where: 'Yer', slot: 'İmza vaxtı', order: 'Sifariş', show: 'Girişdə bu kodu göstər.', demo: 'Sınaq bileti: kartdan pul çıxmayıb.' },
  ru: { holder: 'Участник', type: 'Билет', when: 'Время', where: 'Место', slot: 'Автограф', order: 'Заказ', show: 'Покажите этот код на входе.', demo: 'Тестовый билет: деньги с карты не списаны.' },
  en: { holder: 'Attendee', type: 'Ticket', when: 'Time', where: 'Place', slot: 'Signing', order: 'Order', show: 'Show this code at the entrance.', demo: 'Test ticket: no money was taken from the card.' },
} satisfies Record<Locale, Record<string, string>>;

export type PdfTicket = { code: string; event: string; startsAt: Date; place: string; type: string; holder: string; order: string; isDemo: boolean; slot: { startsAt: Date; endsAt: Date } | null; locale: Locale };
export const clock = (date: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
/** Gün və saat ayrıca yazılır: birlikdə Node azərbaycanca mətnə ingiliscə "at" əlavə edir. */
export const when = (date: Date, locale: Locale) =>
  `${new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(date)}, ${clock(date)}`;

/** Hər bilet bir A5 səhifədir. Ağ fonda qara QR: çapda və zəif ekranda da oxunur. */
export function ticketsPdf(tickets: PdfTicket[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 0, autoFirstPage: false, info: { Title: tickets[0]?.event ?? '' } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    doc.registerFont('title', font('ticket-title')).registerFont('text', font('ticket-text'));
    for (const ticket of tickets) page(doc, ticket);
    doc.end();
  });
}

function page(doc: PDFKit.PDFDocument, ticket: PdfTicket) {
  doc.addPage();
  const { width, height } = doc.page;
  const [left, inner] = [32, width - 64];
  const t = WORDS[ticket.locale];
  doc.rect(0, 0, width, 132).fill('#7d0f16');
  doc.fillColor('#fff1e6').font('title').fontSize(ticket.event.length > 48 ? 20 : 27).text(ticket.event, left, 28, { width: inner, height: 84, ellipsis: true, lineGap: -4 });

  const { modules } = QRCode.create(ticket.code, { errorCorrectionLevel: 'M' });
  const size = 200;
  const cell = size / modules.size;
  const x = (width - size) / 2;
  doc.fillColor('#000000');
  for (let row = 0; row < modules.size; row++) for (let column = 0; column < modules.size; column++) if (modules.get(row, column)) doc.rect(x + column * cell, 156 + row * cell, cell + 0.05, cell + 0.05);
  doc.fill();
  doc.font('text').fontSize(10).fillColor('#4a2a2a').text(t.show, left, 366, { width: inner, align: 'center' });

  let y = 394;
  for (const [label, value] of [[t.holder, ticket.holder], [t.type, ticket.type], [t.when, when(ticket.startsAt, ticket.locale)], [t.slot, ticket.slot ? `${clock(ticket.slot.startsAt)}–${clock(ticket.slot.endsAt)}` : ''], [t.where, ticket.place], [t.order, ticket.order]] as const) {
    if (!value) continue;
    doc.fontSize(9).fillColor('#6b4b4b').text(label, left, y + 2, { width: 76 });
    doc.fontSize(12).fillColor('#1d0808').text(value, left + 84, y, { width: inner - 84, height: 32, ellipsis: true });
    y = Math.max(doc.y, y + 16) + 7;
  }
  if (ticket.isDemo) doc.fontSize(9).fillColor('#7d0f16').text(t.demo, left, height - 34, { width: inner, align: 'center' });
}
