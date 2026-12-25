import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type AdminHome, type AdminPage, FIXED_PAGES, type HomeData, type HomeInput, type Locale, type PageData, type PageInput, pick, type SearchHit, type SiteData, type SiteSettings } from '@sehne/shared';
import type { Actor } from '../access/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { fail, notFound } from '../common/fail.js';
import { az, image, mediaRow, read, text, translatedIn, words } from '../events/json.js';
import { explain } from '../events/slug.js';
import type { Page, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import { SettingsService } from './settings.service.js';
import { STARTER_PAGES } from './starter-pages.js';
import { toTrash } from './trash.js';

const LINKS = ['instagram', 'facebook', 'youtube', 'telegram'] as const;
const ORDER = [{ position: 'asc' }, { slug: 'asc' }] satisfies Prisma.PageOrderByWithRelationInput[];

/** Saytın koda toxunmadan dəyişən hissəsi: ana səhifə, sabit səhifələr, əlaqə və elan. */
@Injectable()
export class SiteService implements OnApplicationBootstrap {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  /** Əsas dörd səhifə həmişə var. Adminin yazdığına toxunulmur. */
  async onApplicationBootstrap() {
    await this.prisma.page.createMany({ data: STARTER_PAGES, skipDuplicates: true });
  }

  async site(locale: Locale): Promise<SiteData> {
    const [site, pages] = await Promise.all([this.settings.get('site'), this.prisma.page.findMany({ where: { visible: true }, orderBy: ORDER })]);
    return {
      maintenance: site.maintenance,
      banner: site.banner.visible ? { text: pick(site.banner.text, locale), href: site.banner.href } : null,
      phone: site.phone, email: site.email, address: pick(site.address, locale),
      links: LINKS.flatMap((name) => (site[name] ? [{ name, url: site[name] }] : [])),
      pages: pages.map((page) => ({ slug: page.slug, title: text(page.title, locale), inMenu: page.inMenu })),
      seo: { title: pick(site.seo.title, locale), description: pick(site.seo.description, locale) },
    };
  }
  private async images(home: HomeInput) {
    const ids = [home.hero.imageId, ...home.sections.map((section) => section.imageId)].filter((id) => id !== null);
    return new Map((await this.prisma.mediaFile.findMany({ where: { id: { in: ids } } })).map((file) => [file.id, file]));
  }
  async home(locale: Locale): Promise<HomeData> {
    const home = await this.settings.get('home');
    const files = await this.images(home);
    const photo = (id: string | null) => image((id && files.get(id)) || null, locale);
    return {
      hero: { title: pick(home.hero.title, locale), text: pick(home.hero.text, locale), button: pick(home.hero.button, locale), image: photo(home.hero.imageId) },
      sections: home.sections.filter((section) => section.visible).map((section) => ({ kind: section.kind, title: pick(section.title, locale), text: pick(section.text, locale), button: pick(section.button, locale), href: section.href, image: photo(section.imageId) })),
    };
  }
  async page(slug: string, locale: Locale): Promise<PageData> {
    const row = await this.prisma.page.findFirst({ where: { slug, visible: true } });
    if (!row) throw notFound();
    return { slug, title: text(row.title, locale), body: text(row.body, locale), updatedAt: row.updatedAt.toISOString(), translated: locale === 'az' || translatedIn(row.title, row.body).includes(locale) };
  }
  async sitemap() {
    return (await this.prisma.page.findMany({ where: { visible: true } })).map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString(), locales: translatedIn(row.title, row.body) }));
  }

  // Admin

  async adminHome(): Promise<AdminHome> {
    const home = await this.settings.get('home');
    return { ...home, images: [...(await this.images(home)).values()].map(mediaRow) };
  }
  async saveHome(actor: Actor, input: HomeInput) {
    const files = await this.images(input);
    if ([input.hero.imageId, ...input.sections.map((section) => section.imageId)].some((id) => id && !files.has(id))) throw fail(400, 'NO_IMAGE', 'Seçilən şəkil artıq yoxdur, yenidən yüklə');
    await this.prisma.$transaction(async (tx) => {
      const before = await this.settings.get('home', tx);
      await this.settings.set('home', input, tx);
      const brief = (home: HomeInput) => ({ title: home.hero.title.az, sections: home.sections.map((section) => `${section.kind === 'text' ? section.title.az : section.kind}${section.visible ? '' : ' (gizli)'}`) });
      await this.audit.write({ action: 'home.updated', actorId: actor.id, ip: actor.ip, target: { type: 'site', id: 'home' }, before: brief(before), after: brief(input) }, tx);
    });
  }
  adminSite() {
    return this.settings.get('site');
  }
  async saveSite(actor: Actor, input: SiteSettings) {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.settings.get('site', tx);
      // Borca görə bağlamaq maliyyə qərarıdır.
      if (before.blockAfterDays !== input.blockAfterDays && !actor.permissions.has('finance.manage')) throw fail(403, 'FORBIDDEN', 'Borca görə bağlamanı yalnız maliyyəni idarə edən dəyişə bilər');
      await this.settings.set('site', input, tx);
      await this.audit.write({ action: 'site.settings', actorId: actor.id, ip: actor.ip, target: { type: 'site', id: 'site' }, before, after: input }, tx);
    });
  }

  private row = (page: Page): AdminPage => ({ id: page.id, slug: page.slug, title: read(page.title), body: read(page.body), visible: page.visible, inMenu: page.inMenu, fixed: FIXED_PAGES.includes(page.slug), updatedAt: page.updatedAt.toISOString() });
  async pages(): Promise<AdminPage[]> {
    return (await this.prisma.page.findMany({ orderBy: ORDER })).map(this.row);
  }
  async adminPage(id: string): Promise<AdminPage> {
    const page = await this.prisma.page.findUnique({ where: { id } });
    if (!page) throw notFound();
    return this.row(page);
  }
  async savePage(actor: Actor, id: string | null, input: PageInput) {
    return this.prisma
      .$transaction(async (tx) => {
        const old = id ? await tx.page.findUnique({ where: { id } }) : null;
        if (id && !old) throw notFound();
        if (old && FIXED_PAGES.includes(old.slug) && old.slug !== input.slug) throw fail(409, 'PAGE_FIXED', 'Əsas səhifənin ünvanı dəyişmir', { slug: 'Əsas səhifənin ünvanı dəyişmir' });
        const page = old ? await tx.page.update({ where: { id: old.id }, data: input }) : await tx.page.create({ data: { ...input, position: 100 } });
        await this.audit.write({ action: old ? 'page.updated' : 'page.created', actorId: actor.id, ip: actor.ip, target: { type: 'page', id: page.id }, before: { name: old ? az(old.title) : input.title.az }, after: { slug: input.slug, visible: input.visible, inMenu: input.inMenu } }, tx);
        return { id: page.id };
      })
      .catch(explain({ unique: ['slug', 'Bu ünvanda səhifə artıq var'] }));
  }
  async removePage(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const page = await tx.page.findUnique({ where: { id } });
      if (!page) throw notFound();
      if (FIXED_PAGES.includes(page.slug)) throw fail(409, 'PAGE_FIXED', 'Əsas səhifə silinmir. Saytdan gizlədə bilərsən');
      await toTrash(tx, actor, az(page.title), { type: 'page', row: page });
      await tx.page.delete({ where: { id } });
      await this.audit.write({ action: 'page.deleted', actorId: actor.id, ip: actor.ip, target: { type: 'page', id }, before: { name: az(page.title) } }, tx);
    });
  }

  /** Ctrl+K. Hər növ yalnız öz icazəsi olana görünür. */
  async search(actor: Actor, q: string): Promise<SearchHit[]> {
    const terms = words(q);
    if (q.length < 2 || !terms.length) return [];
    const can = actor.permissions;
    const match = { AND: terms.map((word) => ({ searchText: { contains: word } })) };
    const take = 5;
    const [events, guests, orders, courses, requests, users] = await Promise.all([
      can.has('event.read') ? this.prisma.event.findMany({ where: { ...match, deletedAt: null }, take, orderBy: { startsAt: 'desc' } }) : [],
      can.has('guest.edit') ? this.prisma.speaker.findMany({ where: match, take }) : [],
      can.has('order.read') ? this.prisma.order.findMany({ where: match, take, orderBy: { id: 'desc' }, include: { event: true } }) : [],
      can.has('course.edit') ? this.prisma.course.findMany({ where: match, take }) : [],
      can.has('request.manage') ? this.prisma.eventRequest.findMany({ where: match, take, orderBy: { id: 'desc' } }) : [],
      can.has('user.read') ? this.users.list(actor, { q, page: 1 }) : null,
    ]);
    const day = (date: Date | null) => (date ? new Date(date.getTime() + 4 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('.') : '');
    return [
      ...events.map((row): SearchHit => ({ type: 'event', title: az(row.title), note: day(row.startsAt), href: `/admin/tedbirler/${row.id}` })),
      ...(users?.items ?? []).slice(0, take).map((row): SearchHit => ({ type: 'user', title: row.name, note: row.email, href: `/admin/istifadeciler/${row.id}` })),
      ...orders.map((row): SearchHit => ({ type: 'order', title: `${row.number}, ${row.buyerName}`, note: az(row.event.title), href: `/admin/sifarisler/${row.id}` })),
      ...courses.map((row): SearchHit => ({ type: 'course', title: row.name, note: '', href: `/admin/kurslar/${row.id}` })),
      ...guests.map((row): SearchHit => ({ type: 'guest', title: az(row.name), note: az(row.role), href: `/admin/qonaqlar/${row.id}` })),
      ...requests.map((row): SearchHit => ({ type: 'request', title: row.name, note: row.email, href: `/admin/sorgular/${row.id}` })),
    ];
  }
}
