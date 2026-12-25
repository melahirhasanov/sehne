import { hash, verify } from '@node-rs/argon2';

// Paketin susmaya görə alqoritmi Argon2id-dir. Parametrlər OWASP tövsiyəsidir.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
let dummy: Promise<string> | undefined;

export const hashPassword = (password: string) => hash(password, OPTIONS);

/** Hesab olmasa da eyni qədər vaxt aparır ki, e-poçtun qeydiyyatda olduğu bilinməsin. */
export async function checkPassword(stored: string | null | undefined, password: string): Promise<boolean> {
  dummy ??= hashPassword('mövcud olmayan hesab');
  const ok = await verify(stored ?? (await dummy), password);
  return ok && Boolean(stored);
}
