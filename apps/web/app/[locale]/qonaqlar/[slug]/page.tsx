import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { EventList } from '@/components/site/event-list';
import { Portrait } from '@/components/site/guest-list';
import { Prose } from '@/components/site/prose';
import { SiteShell } from '@/components/site/site-shell';
import { Notice } from '@/components/ui/notice';
import { Link } from '@/i18n/navigation';
import { jsonLd, pageMeta, urlOf } from '@/lib/seo';
import { getGuest } from '@/lib/site-api';

export async function generateMetadata({ params }: PageProps<'/[locale]/qonaqlar/[slug]'>): Promise<Metadata> {
  const [{ slug }, locale, t] = await Promise.all([params, getLocale(), getTranslations('guests')]);
  const guest = await getGuest(slug, locale);
  if (!guest) return {};
  const about = guest.bio.replace(/\s+/g, ' ').slice(0, 160);
  return pageMeta({ href: `/qonaqlar/${guest.slug}`, locale, locales: guest.locales, title: guest.name, description: about || guest.role || t('description') });
}

export default async function GuestPage({ params }: PageProps<'/[locale]/qonaqlar/[slug]'>) {
  const [{ slug }, locale, t] = await Promise.all([params, getLocale(), getTranslations('guests')]);
  const guest = await getGuest(slug, locale);
  if (!guest) notFound();
  const lang = guest.locales.includes(locale) ? undefined : 'az';
  const url = urlOf(`/qonaqlar/${guest.slug}`, locale);
  return (
    <SiteShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ '@context': 'https://schema.org', '@type': 'Person', name: guest.name, url, ...(guest.role && { jobTitle: guest.role }), ...(guest.links.length > 0 && { sameAs: guest.links.map((link) => link.url) }) }) }} />
      <Link href="/qonaqlar" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('all')}</Link>
      <div className="mt-4 grid gap-8 md:grid-cols-[18rem_1fr] lg:gap-14">
        <Portrait guest={guest} sizes="18rem" className="aspect-square w-full max-w-72" />
        <div className="min-w-0" lang={lang}>
          <h1 className="text-5xl break-words sm:text-7xl">{guest.name}</h1>
          {guest.role && <p className="mt-3 text-xl text-muted">{guest.role}</p>}
          {lang && <Notice className="my-5">{t('untranslated')}</Notice>}
          <div className="mt-6"><Prose text={guest.bio} /></div>
          {guest.links.length > 0 && <ul className="mt-6 flex flex-wrap gap-x-6">{guest.links.map((link, index) => <li key={index}><a href={link.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 hover:no-underline">{link.label}</a></li>)}</ul>}
        </div>
      </div>
      <section className="mt-14"><h2 className="mb-6 text-3xl sm:text-4xl">{t('upcoming')}</h2>{guest.upcoming.length ? <EventList events={guest.upcoming} level="h3" /> : <p className="text-lg">{t('noUpcoming')}</p>}</section>
      {guest.past.length > 0 && <section className="mt-14"><h2 className="mb-6 text-3xl sm:text-4xl">{t('past')}</h2><EventList events={guest.past} level="h3" /></section>}
    </SiteShell>
  );
}
