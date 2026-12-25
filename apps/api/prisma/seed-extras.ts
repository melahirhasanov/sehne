import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { EMPTY_TEXT, fold, type Localized, type RequestBudget, type RequestService, type RequestStatus, splitSlots } from '@sehne/shared';
import PDFDocument from 'pdfkit';
import type { MediaService } from '../src/media/media.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

const t = (az: string, ru: string, en: string): Localized => ({ az, ru, en });

/** İmza günü nümunəsi: son iki saat, 30 dəqiqədən bir. */
export async function seedSigning(prisma: PrismaService): Promise<boolean> {
  if (await prisma.signingDay.count()) return false;
  const event = await prisma.event.findFirst({ where: { slug: 'kuleyin-yaddasi', deletedAt: null, startsAt: { gt: new Date() } }, include: { ticketTypes: true } });
  if (!event) return false;
  const slots = splitSlots(new Date(event.endsAt!.getTime() - 2 * 3_600_000).toISOString(), event.endsAt!.toISOString(), 30, 30);
  await prisma.signingDay.create({ data: { eventId: event.id, slots: { create: slots.map((slot, index) => ({ ...slot, firstNumber: index * 30 + 1, numbers: 30 })) } } });
  if (event.ticketTypes.length && !event.ticketTypes.some((type) => type.withBook)) {
    await prisma.ticketType.create({ data: { eventId: event.id, name: t('Bilet və kitab', 'Билет и книга', 'Ticket and book'), description: EMPTY_TEXT, price: 2500, quantity: 60, maxPerOrder: 4, position: event.ticketTypes.length, withBook: true } });
  }
  return true;
}

const PHOTOS: [file: string, alt: Localized][] = [
  ['hall', t('Zal, pərdə hələ bağlıdır', 'Зал, занавес ещё закрыт', 'The hall with the curtain still closed')],
  ['mic', t('Səhnədə mikrofon', 'Микрофон на сцене', 'A microphone on the stage')],
  ['book', t('Kitab', 'Книга', 'A book')],
];
const pdf = (text: string) =>
  new Promise<Buffer>((resolve) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks)));
    doc.font(fileURLToPath(new URL('../assets/ticket-title.ttf', import.meta.url))).fontSize(48).text(text);
    doc.end();
  });

/** Şəkillər saytın öz 3D səhnələridir: real adam və real tədbir göstərilmir. */
export async function seedArchive(prisma: PrismaService, media: MediaService): Promise<boolean> {
  if (await prisma.eventArchive.count()) return false;
  const event = await prisma.event.findFirst({ where: { slug: 'payiz-oxulari', deletedAt: null, endsAt: { lt: new Date() } } });
  if (!event) return false;
  await prisma.eventArchive.create({ data: { eventId: event.id, visible: true, videos: [], text: t('Üç müəllif, üç hekayə və zalın uzun söhbəti. Axşamdan qalanlar buradadır.', 'Три автора, три рассказа и долгий разговор с залом. Здесь то, что осталось от вечера.', 'Three authors, three stories and a long talk with the audience. This is what remained of the evening.') } });
  for (const [position, [file, alt]] of PHOTOS.entries()) {
    const { id } = await media.upload(await readFile(fileURLToPath(new URL(`../../web/assets/posters/${file}.webp`, import.meta.url))));
    await media.setAlt(id, alt);
    await prisma.archivePhoto.create({ data: { eventId: event.id, mediaId: id, position } });
  }
  const data = await pdf('Payız oxuları');
  const { id } = await prisma.archiveFile.create({ data: { eventId: event.id, size: data.length, position: 0, title: t('Axşamın proqramı', 'Программа вечера', 'Programme of the evening') } });
  await media.saveFile(id, data);
  return true;
}

type Sample = { name: string; email: string; phone: string; type: string; inDays: number | null; guests: number; budget: RequestBudget; wantedGuest: string; services: RequestService[]; message: string; status: RequestStatus };
const REQUESTS: Sample[] = [
  { name: 'Fidan Nümunə', email: 'fidan@sehne.test', phone: '+994 50 000 00 01', type: 'seminar', inDays: 60, guests: 120, budget: 'FROM_5000', wantedGuest: 'Ülkər Vəliyeva', services: ['VENUE', 'SOUND_LIGHT', 'FOOD'], message: 'Şirkətimizin illik toplantısı üçün yarım günlük seminar istəyirik.', status: 'NEW' },
  { name: 'Elvin Nümunə', email: 'elvin@sehne.test', phone: '+994 50 000 00 02', type: 'konsert', inDays: null, guests: 80, budget: 'UNKNOWN', wantedGuest: '', services: ['SOUND_LIGHT', 'PHOTO_VIDEO'], message: '', status: 'TALKING' },
];

export async function seedRequests(prisma: PrismaService): Promise<number> {
  if (await prisma.eventRequest.count()) return 0;
  const types = new Map((await prisma.eventType.findMany()).map((type) => [type.slug, type.id]));
  for (const { type, inDays, ...item } of REQUESTS) {
    const day = inDays === null ? null : new Date(new Date(Date.now() + inDays * 86_400_000).toISOString().slice(0, 10));
    await prisma.eventRequest.create({ data: { ...item, typeId: types.get(type) ?? null, day, locale: 'az', searchText: fold(`${item.name} ${item.email} ${item.phone} ${item.wantedGuest}`) } });
  }
  return REQUESTS.length;
}
