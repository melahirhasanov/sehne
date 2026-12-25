import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { adminSearchSchema, type HomeInput, homeSchema, langQuerySchema, type PageInput, pageInputSchema, type SiteSettings, siteSettingsSchema } from '@sehne/shared';
import type { z } from 'zod';
import { Can, CurrentActor, InArea, Public } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { SiteService } from './site.service.js';
import { TrashService } from './trash.service.js';

type Lang = z.output<typeof langQuerySchema>;
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('site')
@Controller()
export class SiteController {
  constructor(
    @Inject(SiteService) private readonly service: SiteService,
    @Inject(TrashService) private readonly trash: TrashService,
  ) {}

  @Public() @Get('site')
  site(@Query(new ZodPipe(langQuerySchema)) { lang }: Lang) {
    return this.service.site(lang);
  }
  @Public() @Get('home')
  home(@Query(new ZodPipe(langQuerySchema)) { lang }: Lang) {
    return this.service.home(lang);
  }
  @Public() @Get('pages/:slug')
  page(@Param('slug') slug: string, @Query(new ZodPipe(langQuerySchema)) { lang }: Lang) {
    return this.service.page(slug, lang);
  }

  @Can('content.edit') @Get('admin/home')
  adminHome() {
    return this.service.adminHome();
  }
  @Can('content.edit') @Put('admin/home') @HttpCode(204) @Accepts(homeSchema)
  saveHome(@CurrentActor() actor: Actor, @Body(new ZodPipe(homeSchema)) body: HomeInput) {
    return this.service.saveHome(actor, body);
  }
  @Can('content.edit') @Get('admin/site')
  adminSite() {
    return this.service.adminSite();
  }
  @Can('content.edit') @Put('admin/site') @HttpCode(204) @Accepts(siteSettingsSchema)
  saveSite(@CurrentActor() actor: Actor, @Body(new ZodPipe(siteSettingsSchema)) body: SiteSettings) {
    return this.service.saveSite(actor, body);
  }
  @Can('content.edit') @Get('admin/pages')
  pages() {
    return this.service.pages();
  }
  @Can('content.edit') @Get('admin/pages/:id')
  adminPage(@Id() id: string) {
    return this.service.adminPage(id);
  }
  @Can('content.edit') @Post('admin/pages') @Accepts(pageInputSchema)
  addPage(@CurrentActor() actor: Actor, @Body(new ZodPipe(pageInputSchema)) body: PageInput) {
    return this.service.savePage(actor, null, body);
  }
  @Can('content.edit') @Put('admin/pages/:id') @Accepts(pageInputSchema)
  savePage(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(pageInputSchema)) body: PageInput) {
    return this.service.savePage(actor, id, body);
  }
  @Can('content.edit') @Delete('admin/pages/:id') @HttpCode(204)
  removePage(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.removePage(actor, id);
  }

  @Can('event.delete', 'guest.edit', 'venue.edit', 'ticket.edit', 'content.edit') @Get('admin/trash')
  trashList(@CurrentActor() actor: Actor) {
    return this.trash.list(actor);
  }
  @Can('event.delete', 'guest.edit', 'venue.edit', 'ticket.edit', 'content.edit') @Post('admin/trash/:type/:id/restore') @HttpCode(204)
  restore(@CurrentActor() actor: Actor, @Param('type') type: string, @Id() id: string) {
    return this.trash.restore(actor, type, id);
  }
  /** Hər işçi axtara bilər, nəticə onun icazələrinə görə seçilir. */
  @InArea('admin') @Get('admin/search')
  search(@CurrentActor() actor: Actor, @Query(new ZodPipe(adminSearchSchema)) { q }: z.output<typeof adminSearchSchema>) {
    return this.service.search(actor, q);
  }
}
