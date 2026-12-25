import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { financeQuerySchema, type GroupFeeInput, groupFeeSchema, invoicesQuerySchema } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { FeesService } from './fees.service.js';
import { ReportsService } from './reports.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
type Period = z.output<typeof financeQuerySchema>;

@ApiTags('finance')
@Controller()
export class FinanceController {
  constructor(
    @Inject(FeesService) private readonly fees: FeesService,
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  @SignedIn() @Get('my/invoices')
  mine(@CurrentActor() actor: Actor) {
    return this.fees.mine(actor);
  }
  @SignedIn() @Post('my/invoices/:id/pay') @HttpCode(200)
  pay(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.fees.pay(actor, id);
  }

  @Can('finance.read') @Get('admin/finance')
  finance(@Query(new ZodPipe(financeQuerySchema)) { month, demo }: Period) {
    return this.reports.finance(month, demo);
  }
  @Can('finance.read') @Get('admin/finance.xlsx')
  async financeFile(@Query(new ZodPipe(financeQuerySchema)) { month, demo }: Period, @Res() response: Response) {
    response.type(XLSX).attachment(`maliyye${month ? `-${month}` : ''}.xlsx`).send(await this.reports.financeXlsx(month, demo));
  }
  @Can('event.read', 'finance.read', 'journal.read', 'order.read', 'course.edit', 'request.manage') @Get('admin/today')
  today(@CurrentActor() actor: Actor) {
    return this.reports.today(actor);
  }
  @Can('finance.read', 'journal.read', 'order.read') @Get('admin/reports')
  activity() {
    return this.reports.activity();
  }
  @Can('finance.read', 'journal.read', 'order.read') @Get('admin/reports.xlsx')
  async activityFile(@Res() response: Response) {
    response.type(XLSX).attachment('hesabat.xlsx').send(await this.reports.activityXlsx());
  }
  @Can('finance.read') @Get('admin/invoices')
  invoices(@Query(new ZodPipe(invoicesQuerySchema)) query: z.output<typeof invoicesQuerySchema>) {
    return this.fees.list(query);
  }
  @Can('finance.manage') @Post('admin/invoices/:id/cash') @HttpCode(204)
  cash(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.fees.cash(actor, id);
  }
  @Can('finance.manage') @Post('admin/invoices/:id/cancel') @HttpCode(204)
  cancel(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.fees.cancel(actor, id);
  }
  @Can('finance.manage') @Post('admin/invoices/:id/refund') @HttpCode(204)
  refund(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.fees.refund(actor, id);
  }
  @Can('finance.manage') @Get('admin/groups/:id/fee')
  fee(@Id() id: string) {
    return this.fees.fee(id);
  }
  @Can('finance.manage') @Put('admin/groups/:id/fee') @HttpCode(204) @Accepts(groupFeeSchema)
  setFee(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(groupFeeSchema)) body: GroupFeeInput) {
    return this.fees.setFee(actor, id, body);
  }
}
