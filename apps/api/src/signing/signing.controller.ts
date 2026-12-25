import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { bookSchema, callNextSchema, changeSlotSchema, dedicationSchema, langSchema, pauseSchema, signingInputSchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { SigningService } from './signing.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('signing')
@Controller()
export class SigningController {
  constructor(@Inject(SigningService) private readonly signing: SigningService) {}

  @Public() @Get('events/:slug/signing')
  screen(@Param('slug') slug: string, @Query(new ZodPipe(langSchema)) { lang }: z.output<typeof langSchema>) {
    return this.signing.screen(slug, lang);
  }

  /** null cavabı boş gövdə olmasın deyə obyektin içindədir. */
  @Public() @Get('tickets/:code/signing')
  async mine(@Param('code') code: string) {
    return { signing: await this.signing.mine(code) };
  }

  @Public() @Put('tickets/:code/dedication') @HttpCode(204) @Accepts(dedicationSchema)
  dedication(@Param('code') code: string, @Body(new ZodPipe(dedicationSchema)) { text }: z.output<typeof dedicationSchema>) {
    return this.signing.setDedication(code, text);
  }

  @Public() @Put('orders/:token/slot') @HttpCode(204) @Accepts(changeSlotSchema)
  slot(@Param('token') token: string, @Body(new ZodPipe(changeSlotSchema)) { slotId }: z.output<typeof changeSlotSchema>) {
    return this.signing.changeSlot(token, slotId);
  }

  @Can('ticket.edit') @Get('admin/events/:id/signing')
  detail(@Id() id: string) {
    return this.signing.detail(id);
  }

  @Can('ticket.edit') @Put('admin/events/:id/signing') @HttpCode(204) @Accepts(signingInputSchema)
  save(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(signingInputSchema)) body: z.output<typeof signingInputSchema>) {
    return this.signing.save(actor, id, body);
  }

  @Can('ticket.edit') @Delete('admin/events/:id/signing') @HttpCode(204)
  remove(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.signing.remove(actor, id);
  }

  @Can('signing.run') @Get('admin/signing')
  list() {
    return this.signing.list();
  }

  @Can('signing.run') @Get('admin/signing/:id')
  board(@Id() id: string) {
    return this.signing.board(id);
  }

  @Can('signing.run') @Post('admin/signing/:id/next') @HttpCode(200) @Accepts(callNextSchema)
  next(@Id() id: string, @Body(new ZodPipe(callNextSchema)) body: z.output<typeof callNextSchema>) {
    return this.signing.callNext(id, body);
  }

  @Can('signing.run') @Post('admin/signing/:id/pause') @HttpCode(200) @Accepts(pauseSchema)
  pause(@Id() id: string, @Body(new ZodPipe(pauseSchema)) { paused }: z.output<typeof pauseSchema>) {
    return this.signing.pause(id, paused);
  }

  @Can('signing.run') @Post('admin/signing/:id/tickets/:ticketId/back') @HttpCode(200)
  back(@Id() id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.signing.bringBack(id, ticketId);
  }

  @Can('signing.run') @Post('admin/signing/:id/tickets/:ticketId/book') @HttpCode(200) @Accepts(bookSchema)
  book(@Id() id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string, @Body(new ZodPipe(bookSchema)) { given }: z.output<typeof bookSchema>) {
    return this.signing.giveBook(id, ticketId, given);
  }
}
