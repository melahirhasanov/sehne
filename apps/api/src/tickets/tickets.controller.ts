import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Query, type RawBodyRequest, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createOrderSchema, demoSubmitSchema, joinWaitlistSchema, langSchema, offerQuerySchema, promoCheckSchema, refundRequestSchema, transferSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { fail } from '../common/fail.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from './payments.service.js';

type Lang = z.output<typeof langSchema>;

/** Bilet almaq üçün hesab lazım deyil. Sifarişə giriş linkdəki imzalı açarladır. Limitlər genişdir: mobil şəbəkədə çox adamın IP-si eynidir. */
@ApiTags('tickets')
@Controller()
export class TicketsController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(RateLimitService) private readonly limit: RateLimitService,
  ) {}

  @Public() @Get('events/:slug/tickets')
  offer(@Param('slug') slug: string, @Query(new ZodPipe(offerQuerySchema)) { lang, invite }: z.output<typeof offerQuerySchema>) {
    return this.orders.offer(slug, lang, invite);
  }

  @Public() @Post('events/:slug/orders') @Accepts(createOrderSchema)
  async create(@Req() request: Request, @Param('slug') slug: string, @Body(new ZodPipe(createOrderSchema)) body: z.output<typeof createOrderSchema>) {
    await this.limit.hit('order', request.ip ?? '', 60, 10);
    if (body.promo) await this.limit.hit('promo', request.ip ?? '', 40, 10);
    return this.orders.create(slug, body);
  }

  @Public() @Post('events/:slug/promo') @HttpCode(200) @Accepts(promoCheckSchema)
  async promo(@Req() request: Request, @Param('slug') slug: string, @Body(new ZodPipe(promoCheckSchema)) body: z.output<typeof promoCheckSchema>) {
    await this.limit.hit('promo', request.ip ?? '', 40, 10);
    return this.orders.checkPromo(slug, body.items, body.promo);
  }

  @Public() @Post('events/:slug/waitlist') @HttpCode(204) @Accepts(joinWaitlistSchema)
  async waitlist(@Req() request: Request, @Param('slug') slug: string, @Body(new ZodPipe(joinWaitlistSchema)) body: z.output<typeof joinWaitlistSchema>) {
    await this.limit.hit('waitlist', request.ip ?? '', 30, 10);
    await this.orders.joinWaitlist(slug, body);
  }

  @Public() @Get('orders/:token')
  order(@Param('token') token: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.orders.view(token, lang);
  }

  @Public() @Post('orders/:token/pay') @HttpCode(200)
  pay(@Param('token') token: string) {
    return this.orders.pay(token);
  }

  @Public() @Post('orders/:token/cancel') @HttpCode(204)
  cancel(@Param('token') token: string) {
    return this.orders.cancel(token);
  }

  @Public() @Post('orders/:token/refunds') @HttpCode(200) @Accepts(refundRequestSchema)
  refund(@Param('token') token: string, @Body(new ZodPipe(refundRequestSchema)) body: z.output<typeof refundRequestSchema>) {
    return this.orders.requestRefund(token, body.ticketIds, body.reason);
  }

  @Public() @Post('orders/:token/transfer') @HttpCode(204) @Accepts(transferSchema)
  transfer(@Param('token') token: string, @Body(new ZodPipe(transferSchema)) body: z.output<typeof transferSchema>) {
    return this.orders.transfer(token, body);
  }

  @Public() @Get('tickets/:code')
  ticket(@Param('code') code: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.orders.ticket(code, lang);
  }

  @Public() @Get('tickets/:code/pdf')
  async pdf(@Param('code') code: string, @Query(new ZodPipe(langSchema)) { lang }: Lang, @Res() response: Response) {
    const file = await this.orders.pdf(code, lang);
    response.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="bilet.pdf"' }).send(file);
  }

  @SignedIn() @Get('me/tickets')
  mine(@CurrentActor() actor: Actor) {
    return this.orders.mine(actor);
  }

  /** Bankın serveri çağırır. İmza xam gövdə üzərindən yoxlanır. */
  @Public() @Post('payments/callback') @HttpCode(204)
  async callback(@Req() request: RawBodyRequest<Request>, @Headers('x-payment-signature') signature = '') {
    if (!request.rawBody) throw fail(400, 'EMPTY_BODY', 'Sorğu boşdur');
    await this.payments.receive(request.rawBody, signature);
  }

  @Public() @Get('demo-bank/:ref')
  demo(@Param('ref') ref: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.payments.demoView(ref, lang);
  }

  /** Kart nömrəsi və CVV bura gəlmir, yalnız sınaq ssenarisinin adı. */
  @Public() @Post('demo-bank/:ref') @HttpCode(200) @Accepts(demoSubmitSchema)
  demoSubmit(@Param('ref') ref: string, @Body(new ZodPipe(demoSubmitSchema)) { scenario }: z.output<typeof demoSubmitSchema>) {
    return this.payments.demoSubmit(ref, scenario);
  }
}
