import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: z.url().default('http://localhost:3000'),
    DATABASE_URL: z.string().startsWith('postgres'),
    /** Giriş tokenlərini imzalayır və iki mərhələli giriş açarlarını şifrələyir. */
    AUTH_SECRET: z.string().min(32),
    /** Bilet kodlarını və sifariş linklərini imzalayır. Dəyişsən, satılmış biletlər işləmir. */
    TICKET_SECRET: z.string().min(32),
    MFA_ENFORCED: flag.default(true),
    SMTP_URL: z.string().startsWith('smtp').optional().or(z.literal('').transform(() => undefined)),
    /** Brevo-nun https açarı: SMTP portları bağlı olan serverdə (Render pulsuz) SMTP_URL əvəzinə. */
    BREVO_API_KEY: z.string().default(''),
    /** Təqdimat saytı: nümunə hesablar, telefon kodu və poçtsuz işləyə bilər. Real istifadədə false. */
    DEMO_SITE: flag.default(false),
    MAIL_FROM: z.string().default('Səhnə <noreply@sehne.test>'),
    /** SMTP yoxdursa, məktublar bu qovluğa yazılır (yalnız inkişaf). */
    MAIL_DIR: z.string().default('../../.data/mail'),
    /** Yüklənən şəkillər. Serverdə qalıcı diskdə olmalıdır. */
    MEDIA_DIR: z.string().default('../../.data/media'),
    /** cloudinary://açar:sirr@bulud. Boşdursa, fayllar yalnız MEDIA_DIR-dədir. */
    CLOUDINARY_URL: z.string().regex(/^cloudinary:\/\/[^:@/]+:[^:@/]+@[\w-]+$/).optional().or(z.literal('').transform(() => undefined)),
    CLOUDINARY_API: z.url().default('https://api.cloudinary.com'),
    /** Video dərs serveri (LiveKit). Brauzer də bu ünvana qoşulur. Boşdursa, video otaq bağlıdır. */
    LIVEKIT_URL: z.string().regex(/^wss?:\/\//).optional().or(z.literal('').transform(() => undefined)),
    LIVEKIT_API_KEY: z.string().default(''),
    LIVEKIT_API_SECRET: z.string().default(''),
    /** Real provayder qoşulanda siyahıya əlavə olunur. */
    PAYMENT_PROVIDER: z.enum(['DEMO_CARD']).default('DEMO_CARD'),
  })
  .superRefine((env, ctx) => {
    if (env.LIVEKIT_URL && (!env.LIVEKIT_API_KEY || env.LIVEKIT_API_SECRET.length < 32)) ctx.addIssue({ code: 'custom', path: ['LIVEKIT_API_SECRET'], message: 'açar və ən azı 32 simvolluq sirr lazımdır' });
    if (env.NODE_ENV !== 'production') return;
    if (!env.SMTP_URL && !env.BREVO_API_KEY && !env.DEMO_SITE) ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'məcburidir' });
    if (!env.MFA_ENFORCED && !env.DEMO_SITE) ctx.addIssue({ code: 'custom', path: ['MFA_ENFORCED'], message: 'serverdə söndürülə bilməz' });
    if (!env.WEB_ORIGIN.startsWith('https://')) ctx.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: 'https olmalıdır' });
    if (env.LIVEKIT_URL && !env.LIVEKIT_URL.startsWith('wss://')) ctx.addIssue({ code: 'custom', path: ['LIVEKIT_URL'], message: 'wss olmalıdır' });
  });
export type Env = z.infer<typeof schema>;
export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Dəyərləri yox, yalnız adları yazırıq ki, sirr loga düşməsin.
    const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Mühit dəyişənləri yanlışdır: ${names}. .env.example faylına bax.`);
  }
  return result.data;
}
