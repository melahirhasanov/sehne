import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

export const randomToken = () => randomBytes(32).toString('base64url');
/** Yalnız təsadüfi, uzun açarlar üçün. Şifrələr üçün Argon2id işlədilir. */
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const deriveKey = (secret: string) => Buffer.from(hkdfSync('sha256', secret, '', 'sehne-mfa', 32));

export function encrypt(text: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decrypt(value: string, secret: string): string {
  const raw = Buffer.from(value, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
