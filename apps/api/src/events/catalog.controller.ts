import { Controller, Get, Header, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { eventsQuerySchema, guestsQuerySchema, langSchema } from '@sehne/shared';
import type { z } from 'zod';
import { Public } from '../access/access.decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CourseSiteService } from '../courses/course-site.service.js';
import { SiteService } from '../site/site.service.js';
import { CatalogService } from './catalog.service.js';

type Lang = z.infer<typeof langSchema>;

/** Saytın açıq hissəsi: giriş tələb olunmur. */
@ApiTags('catalog')
@Public()
@Controller()
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(CourseSiteService) private readonly courses: CourseSiteService,
    @Inject(SiteService) private readonly pages: SiteService,
  ) {}

  @Get('events')
  events(@Query(new ZodPipe(eventsQuerySchema)) query: z.infer<typeof eventsQuerySchema>) {
    return this.catalog.events(query);
  }

  @Get('events/:slug')
  event(@Param('slug') slug: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.catalog.event(slug, lang);
  }

  @Get('events/:slug/calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="tedbir.ics"')
  calendar(@Param('slug') slug: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.catalog.calendar(slug, lang);
  }

  @Get('event-types')
  types(@Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.catalog.types(lang);
  }

  @Get('guests')
  guests(@Query(new ZodPipe(guestsQuerySchema)) query: z.infer<typeof guestsQuerySchema>) {
    return this.catalog.guests(query);
  }

  @Get('guests/:slug')
  guest(@Param('slug') slug: string, @Query(new ZodPipe(langSchema)) { lang }: Lang) {
    return this.catalog.guest(slug, lang);
  }

  @Get('sitemap')
  async sitemap() {
    return { ...(await this.catalog.sitemap()), courses: await this.courses.sitemap(), pages: await this.pages.sitemap() };
  }
}
