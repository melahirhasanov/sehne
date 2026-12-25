import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { adminEventsQuerySchema, adminListQuerySchema, cancelSchema, createEventSchema, guestInputSchema, guestPrivateSchema, publishSchema, typeInputSchema, updateEventSchema, venueInputSchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { EventsService } from './events.service.js';
import { GuestsService } from './guests.service.js';
import { VenuesService } from './venues.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('admin: events')
@Controller('admin')
export class AdminEventsController {
  constructor(
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(GuestsService) private readonly guests: GuestsService,
    @Inject(VenuesService) private readonly venues: VenuesService,
  ) {}

  @Can('event.read') @Get('events')
  list(@Query(new ZodPipe(adminEventsQuerySchema)) query: z.infer<typeof adminEventsQuerySchema>) {
    return this.events.list(query);
  }

  @Can('event.read') @Get('event-options')
  options() {
    return this.events.options();
  }

  @Can('event.read') @Get('events/:id')
  detail(@Id() id: string) {
    return this.events.detail(id);
  }

  @Can('event.edit') @Post('events') @Accepts(createEventSchema)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(createEventSchema)) body: z.infer<typeof createEventSchema>) {
    return this.events.create(actor, body);
  }

  @Can('event.edit') @Post('events/:id/copy')
  copy(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.events.copy(actor, id);
  }

  @Can('event.edit') @Put('events/:id') @HttpCode(204) @Accepts(updateEventSchema)
  update(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(updateEventSchema)) body: z.infer<typeof updateEventSchema>) {
    return this.events.update(actor, id, body.version, body.event);
  }

  @Can('event.publish') @Post('events/:id/publish') @HttpCode(204) @Accepts(publishSchema)
  publish(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(publishSchema)) body: z.infer<typeof publishSchema>) {
    return this.events.publish(actor, id, body.at);
  }

  @Can('event.publish') @Post('events/:id/unpublish') @HttpCode(204)
  unpublish(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.events.unpublish(actor, id);
  }

  @Can('event.publish') @Post('events/:id/cancel') @HttpCode(204) @Accepts(cancelSchema)
  cancel(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(cancelSchema)) body: z.infer<typeof cancelSchema>) {
    return this.events.cancel(actor, id, body.reason);
  }

  @Can('event.delete') @Delete('events/:id') @HttpCode(204)
  remove(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.events.remove(actor, id);
  }

  @Can('event.delete') @Post('events/:id/restore') @HttpCode(204)
  restore(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.events.restore(actor, id);
  }

  @Can('guest.edit') @Get('guests')
  listGuests(@Query(new ZodPipe(adminListQuerySchema)) query: z.infer<typeof adminListQuerySchema>) {
    return this.guests.list(query);
  }

  @Can('guest.edit') @Get('guests/:id')
  guest(@Id() id: string) {
    return this.guests.detail(id);
  }

  @Can('guest.edit') @Post('guests') @Accepts(guestInputSchema)
  createGuest(@CurrentActor() actor: Actor, @Body(new ZodPipe(guestInputSchema)) body: z.infer<typeof guestInputSchema>) {
    return this.guests.create(actor, body);
  }

  @Can('guest.edit') @Put('guests/:id') @HttpCode(204) @Accepts(guestInputSchema)
  updateGuest(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(guestInputSchema)) body: z.infer<typeof guestInputSchema>) {
    return this.guests.update(actor, id, body);
  }

  @Can('guest.edit') @Delete('guests/:id') @HttpCode(204)
  removeGuest(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.guests.remove(actor, id);
  }

  @Can('guest.private') @Get('guests/:id/private')
  guestPrivate(@Id() id: string) {
    return this.guests.readPrivate(id);
  }

  @Can('guest.private') @Put('guests/:id/private') @HttpCode(204) @Accepts(guestPrivateSchema)
  setGuestPrivate(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(guestPrivateSchema)) body: z.infer<typeof guestPrivateSchema>) {
    return this.guests.writePrivate(actor, id, body);
  }

  @Can('venue.edit') @Get('venues')
  listVenues(@Query(new ZodPipe(adminListQuerySchema)) query: z.infer<typeof adminListQuerySchema>) {
    return this.venues.list(query);
  }

  @Can('venue.edit') @Get('venues/:id')
  venue(@Id() id: string) {
    return this.venues.detail(id);
  }

  @Can('venue.edit') @Post('venues') @Accepts(venueInputSchema)
  createVenue(@CurrentActor() actor: Actor, @Body(new ZodPipe(venueInputSchema)) body: z.infer<typeof venueInputSchema>) {
    return this.venues.create(actor, body);
  }

  @Can('venue.edit') @Put('venues/:id') @HttpCode(204) @Accepts(venueInputSchema)
  updateVenue(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(venueInputSchema)) body: z.infer<typeof venueInputSchema>) {
    return this.venues.update(actor, id, body);
  }

  @Can('venue.edit') @Delete('venues/:id') @HttpCode(204)
  removeVenue(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.venues.remove(actor, id);
  }

  @Can('venue.edit') @Get('event-types')
  listTypes() {
    return this.venues.listTypes();
  }

  @Can('venue.edit') @Post('event-types') @Accepts(typeInputSchema)
  createType(@CurrentActor() actor: Actor, @Body(new ZodPipe(typeInputSchema)) body: z.infer<typeof typeInputSchema>) {
    return this.venues.createType(actor, body.name);
  }

  @Can('venue.edit') @Put('event-types/:id') @HttpCode(204) @Accepts(typeInputSchema)
  updateType(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(typeInputSchema)) body: z.infer<typeof typeInputSchema>) {
    return this.venues.updateType(actor, id, body.name);
  }

  @Can('venue.edit') @Delete('event-types/:id') @HttpCode(204)
  removeType(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.venues.removeType(actor, id);
  }
}
