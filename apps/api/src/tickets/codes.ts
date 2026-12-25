import { createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Hər iş üçün ayrı açar: bilet kodu ilə sifariş linki və ya bank imzası düzəldilə bilməz. */
const key = (secret: string, purpose: string) => Buffer.from(hkdfSync('sha256', secret, '', `sehne-${purpose}`, 32));
export const hmac = (secret: string, purpose: string, value: string | Buffer) => createHmac('sha256', key(secret, purpose)).update(value).digest();
export const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** 16 baytlıq gövdə (22 işarə) + imza (24 işarə). Nöqtə yoxdur: sayt nöqtəli ünvanı fayl sayır. */
const BODY = 22;
const seal = (secret: string, purpose: string, body: string) => body + hmac(secret, purpose, body).subarray(0, 12).toString('hex');
function open(secret: string, purpose: string, value: string): string | null {
  const body = value.slice(0, BODY);
  return same(Buffer.from(seal(secret, purpose, body)), Buffer.from(value)) ? body : null;
}

/** QR-ın içindəki kod: təsadüfi və imzalı, şəxsi məlumat yoxdur. */
export const ticketCode = (secret: string) => seal(secret, 'ticket', randomBytes(16).toString('base64url'));
export const isTicketCode = (secret: string, code: string) => open(secret, 'ticket', code) !== null;

const idToken = (purpose: string) => (secret: string, id: string) => seal(secret, purpose, Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url'));
const idOf = (purpose: string) => (secret: string, token: string): string | null => {
  const body = open(secret, purpose, token);
  const hex = body && Buffer.from(body, 'base64url').toString('hex');
  return hex && hex.length === 32 ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : null;
};
/** Hesabsız alıcının sifariş linki. Bazada saxlanmır, id-dən hesablanır. */
export const orderToken = idToken('order');
export const orderIdOf = idOf('order');
/** Görüşə linklə girən qonaq özünü bununla tanıdır. */
export const guestToken = idToken('guest');
export const guestIdOf = idOf('guest');

// Oxşar hərflər (0/O, 1/I/L) yoxdur, telefonla deyəndə qarışmır.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const letters = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const orderNumber = () => `S-${letters(8)}`;
export const invoiceNumber = () => `K-${letters(8)}`;
export const certificateCode = () => `SN-${letters(4)}-${letters(4)}-${letters(4)}`;
/** Görüşün qonaq linki. Təxmin etmək olmur, telefonla demək olur. */
export const meetingCode = () => letters(12);
export const inviteCode = () => randomBytes(12).toString('base64url');
export const paymentRef = () => randomBytes(18).toString('base64url');
