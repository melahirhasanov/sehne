import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { checkinSchema, checkinSearchSchema, ordersQuerySchema, promoInputSchema, promosQuerySchema, reasonSchema, refundRequestSchema, salesInputSchema, scanSchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { CheckinService } from './checkin.service.js';
import { SalesService } from './sales.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('admin: tickets')
@Controller('admin')
export class AdminTicketsController {
  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(AdminOrdersService) private readonly orders: AdminOrdersService,
    @Inject(CheckinService) private readonly checkin: CheckinService,
  ) {}

  @Can('ticket.edit') @Get('events/:id/sales')
  detail(@Id() id: string) {
    return this.sales.detail(id);
  }

  @Can('ticket.edit') @Put('events/:id/sales') @HttpCode(204) @Accepts(salesInputSchema)
  save(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(salesInputSchema)) body: z.output<typeof salesInputSchema>) {
    return this.sales.save(actor, id, body);
  }

  @Can('ticket.edit') @Post('events/:id/invite') @HttpCode(204)
  renewInvite(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.sales.renewInvite(actor, id);
  }

  @Can('ticket.edit') @Delete('waitlist/:id') @HttpCode(204)
  removeWaiting(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.sales.removeWaiting(actor, id);
  }

  @Can('ticket.edit') @Get('promos')
  promos(@Query(new ZodPipe(promosQuerySchema)) query: z.output<typeof promosQuerySchema>) {
    return this.sales.promos(query);
  }

  @Can('ticket.edit') @Post('promos') @Accepts(promoInputSchema)
  createPromo(@CurrentActor() actor: Actor, @Body(new ZodPipe(promoInputSchema)) body: z.output<typeof promoInputSchema>) {
    return this.sales.createPromo(actor, body);
  }

  @Can('ticket.edit') @Put('promos/:id') @HttpCode(204) @Accepts(promoInputSchema)
  updatePromo(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(promoInputSchema)) body: z.output<typeof promoInputSchema>) {
    return this.sales.updatePromo(actor, id, body);
  }

  @Can('ticket.edit') @Delete('promos/:id') @HttpCode(204)
  removePromo(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.sales.removePromo(actor, id);
  }

  @Can('order.read') @Get('orders')
  list(@Query(new ZodPipe(ordersQuerySchema)) query: z.output<typeof ordersQuerySchema>) {
    return this.orders.list(query);
  }

  @Can('order.read') @Get('orders/:id')
  order(@Id() id: string) {
    return this.orders.detail(id);
  }

  @Can('order.manage') @Post('orders/:id/approve') @HttpCode(204)
  approve(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.orders.approve(actor, id);
  }

  @Can('order.manage') @Post('orders/:id/reject') @HttpCode(204) @Accepts(reasonSchema)
  reject(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(reasonSchema)) { reason }: z.output<typeof reasonSchema>) {
    return this.orders.reject(actor, id, reason);
  }

  @Can('order.manage') @Post('orders/:id/resend') @HttpCode(204)
  resend(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.orders.resend(actor, id);
  }

  @Can('payment.refund') @Post('orders/:id/refunds') @HttpCode(204) @Accepts(refundRequestSchema)
  refund(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(refundRequestSchema)) body: z.output<typeof refundRequestSchema>) {
    return this.orders.refund(actor, id, body.ticketIds, body.reason);
  }

  @Can('payment.refund') @Post('refunds/:id/accept') @HttpCode(204)
  acceptRefund(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.orders.acceptRefund(actor, id);
  }

  @Can('payment.refund') @Post('refunds/:id/reject') @HttpCode(204) @Accepts(reasonSchema)
  rejectRefund(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(reasonSchema)) { reason }: z.output<typeof reasonSchema>) {
    return this.orders.rejectRefund(actor, id, reason);
  }

  @Can('ticket.checkin') @Get('checkin')
  checkinEvents() {
    return this.checkin.events();
  }

  @Can('ticket.checkin') @Get('checkin/:id')
  checkinEvent(@Id() id: string) {
    return this.checkin.event(id);
  }

  @Can('ticket.checkin') @Get('checkin/:id/search')
  search(@Id() id: string, @Query(new ZodPipe(checkinSearchSchema)) { q }: z.output<typeof checkinSearchSchema>) {
    return this.checkin.search(id, q);
  }

  @Can('ticket.checkin') @Post('checkin/:id/scan') @HttpCode(200) @Accepts(scanSchema)
  scan(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(scanSchema)) body: z.output<typeof scanSchema>) {
    return this.checkin.scan(actor, id, body);
  }

  @Can('ticket.checkin') @Post('checkin/:id/tickets/:ticketId') @HttpCode(200) @Accepts(checkinSchema)
  manual(@CurrentActor() actor: Actor, @Id() id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string, @Body(new ZodPipe(checkinSchema)) { clientId }: z.output<typeof checkinSchema>) {
    return this.checkin.manual(actor, id, ticketId, clientId);
  }

  @Can('ticket.checkin') @Delete('checkin/:id/tickets/:ticketId') @HttpCode(204)
  undo(@CurrentActor() actor: Actor, @Id() id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.checkin.undo(actor, id, ticketId);
  }
}
