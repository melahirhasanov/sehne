import { Inject, Injectable } from '@nestjs/common';
import { DEMO_CARDS, type DemoScenario, type Locale } from '@sehne/shared';
import { z } from 'zod';
import { fail } from '../common/fail.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hmac, same } from './codes.js';
import { sitePath } from './links.js';

export type PaymentState = 'PENDING' | 'SUCCEEDED' | 'FAILED';
export type PaymentResult = { ref: string; status: Exclude<PaymentState, 'PENDING'>; amount: number; card: string | null; failure: string | null };
export type RefundState = 'PROCESSING' | 'SUCCEEDED' | 'FAILED';

/** Real provayder (Epoint, Payriff, bank) eyni interfeyslə qoşulur və PAYMENT_PROVIDER ilə seçilir. */
export interface PaymentProvider {
  readonly name: string;
  readonly isDemo: boolean;
  /** Eyni ref ilə ikinci çağırış ikinci ödəniş yaratmamalıdır. */
  create(payment: { ref: string; amount: number; locale: Locale }): Promise<{ url: string }>;
  /** İmzanı yoxlayır, imza səhvdirsə xəta atır. */
  verifyCallback(raw: Buffer, signature: string): PaymentResult;
  /** Eyni refundId ilə ikinci çağırış ikinci dəfə pul qaytarmamalıdır. */
  refund(request: { ref: string; refundId: string; amount: number }): Promise<RefundState>;
  status(ref: string): Promise<PaymentResult | { ref: string; status: 'PENDING' }>;
}
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

const callback = z.object({ ref: z.string(), status: z.enum(['SUCCEEDED', 'FAILED']), amount: z.number().int(), card: z.string().nullable(), failure: z.string().nullable() });

/** Saxta kart ödənişi: real pul çıxmır, amma nəticə real bankdakı kimi imzalı callback ilə gəlir. */
@Injectable()
export class DemoCardProvider implements PaymentProvider {
  readonly name = 'DEMO_CARD';
  readonly isDemo = true;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async create({ ref, locale }: { ref: string; locale: Locale }) {
    return { url: sitePath(locale, `/odenis/${ref}`) };
  }

  verifyCallback(raw: Buffer, signature: string): PaymentResult {
    if (!same(this.sign(raw), Buffer.from(signature, 'hex'))) throw fail(401, 'BAD_SIGNATURE', 'İmza yanlışdır');
    return callback.parse(JSON.parse(raw.toString('utf8')));
  }

  async refund(): Promise<RefundState> {
    return 'SUCCEEDED';
  }

  /** Demo bankın ayrıca bazası yoxdur, nəticə ödəniş qeydinin özündədir. */
  async status(ref: string) {
    const row = await this.prisma.payment.findUnique({ where: { ref } });
    if (!row || row.status === 'PENDING') return { ref, status: 'PENDING' as const };
    return { ref, status: row.status, amount: row.amount, card: row.card, failure: row.failure };
  }

  /** "Bank" tərəfi: seçilən sınaq kartına uyğun imzalı cavab hazırlayır. */
  respond(ref: string, amount: number, scenario: DemoScenario): { raw: Buffer; signature: string } {
    const card = DEMO_CARDS.find((item) => item.scenario === scenario)!.number.slice(-4);
    const ok = scenario === 'success';
    const raw = Buffer.from(JSON.stringify({ ref, status: ok ? 'SUCCEEDED' : 'FAILED', amount, card, failure: ok ? null : scenario } satisfies PaymentResult));
    return { raw, signature: this.sign(raw).toString('hex') };
  }

  private sign(raw: Buffer) {
    return hmac(this.env.TICKET_SECRET, 'demo-bank', raw);
  }
}
