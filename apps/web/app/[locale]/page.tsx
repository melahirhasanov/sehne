import type { HomeSection } from '@sehne/shared';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Hero } from '@/components/home/hero';
import { CourseList } from '@/components/site/course-list';
import { EventList } from '@/components/site/event-list';
import { Prose } from '@/components/site/prose';
import { AnyLink } from '@/components/site/site-context';
import { SiteFooter, SkipLink } from '@/components/site/site-header';
import { Button } from '@/components/ui/button';
import { Picture } from '@/components/ui/picture';
import { cn } from '@/lib/cn';
import { pageMeta } from '@/lib/seo';
import { getCourses, getEvents, getHome, getSite } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const [t, { seo }] = await Promise.all([getTranslations('meta'), getSite(locale)]);
  return pageMeta({ href: '/', locale, title: seo.title || t('title'), description: seo.description || t('description') });
}

export default async function HomePage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const home = await getHome(locale);
  const [events, courses] = await Promise.all([getEvents({ lang: locale, size: 6 }), home.sections.some((section) => section.kind === 'courses') ? getCourses(locale) : []]);
  const { items, total } = events;
  /** Boş saxlanan sahədə saytın öz mətni görünür. */
  const own = {
    events: { title: t('home.events'), text: '', button: items.length ? t('home.all', { count: total }) : t('home.past'), href: items.length ? '/tedbirler' : '/tedbirler?view=past' },
    courses: { title: t('courses.title'), text: t('courses.text'), button: t('courses.cta'), href: '/kurslar' },
    wish: { title: t('wish.title'), text: t('home.wishText'), button: t('home.wishCta'), href: '/kimi-gormek-isteyirsen' },
    archive: { title: t('home.archive'), text: t('home.archiveText'), button: t('home.archiveCta'), href: '/arxiv' },
    text: { title: '', text: '', button: '', href: '' },
  } satisfies Record<HomeSection['kind'], object>;
  return (
    <>
      <SkipLink href="#content" />
      <main>
        <Hero hero={home.hero} next={items.find((event) => !event.cancelled) ?? null} />
        <div id="content" tabIndex={-1} className="outline-none">
          {home.sections.map((section, index) => {
            const base = own[section.kind];
            const [text, button, href] = [section.text || base.text, section.button || base.button, section.href || base.href];
            return (
              <section key={index} id={section.kind === 'text' ? undefined : section.kind} className={cn('px-5 py-12 sm:px-10 lg:py-16', index % 2 === 1 && 'bg-surface')}>
                <div className={cn(section.image && 'grid gap-x-14 gap-y-8 lg:grid-cols-2')}>
                  <div className="min-w-0">
                    <h2 className="max-w-[18ch] text-4xl break-words sm:text-6xl">{section.title || base.title}</h2>
                    {text && <div className="mt-6"><Prose text={text} /></div>}
                    {section.kind === 'events' && <div className="mt-10">{items.length ? <EventList events={items} level="h3" /> : <p className="max-w-[52ch] text-lg">{t('home.empty')}</p>}</div>}
                    {section.kind === 'courses' && courses.length > 0 && <div className="mt-10"><CourseList courses={courses.slice(0, 4)} level="h3" /></div>}
                    {button && href && <Button asChild variant="secondary" className="mt-8"><AnyLink href={href}>{button}</AnyLink></Button>}
                  </div>
                  {section.image && <Picture image={section.image} alt={section.image.alt} sizes="(min-width: 1024px) 50vw, 100vw" className="max-h-[36rem] w-full object-cover" />}
                </div>
              </section>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
