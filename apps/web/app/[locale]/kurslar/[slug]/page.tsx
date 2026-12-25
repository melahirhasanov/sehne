import { formatAzn } from '@sehne/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ApplicationForm } from '@/components/site/application-form';
import { Prose } from '@/components/site/prose';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Picture } from '@/components/ui/picture';
import { Link } from '@/i18n/navigation';
import { jsonLd, pageMeta, urlOf } from '@/lib/seo';
import { getCourse } from '@/lib/site-api';
import { bakuDate } from '@/lib/baku-date';

export async function generateMetadata({ params }: PageProps<'/[locale]/kurslar/[slug]'>): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const course = await getCourse(slug, locale);
  if (!course) return {};
  return pageMeta({ href: `/kurslar/${course.slug}`, locale, locales: course.translated ? undefined : ['az'], title: course.title, description: course.summary, image: course.cover ? `/api/v1/media/${course.cover.id}/${course.cover.widths.at(-1)}` : undefined });
}

const part = 'border-t border-line py-8';
const heading = 'mb-5 text-3xl sm:text-4xl';

export default async function Page({ params }: PageProps<'/[locale]/kurslar/[slug]'>) {
  const [{ slug }, locale, t, common] = await Promise.all([params, getLocale(), getTranslations('courses'), getTranslations()]);
  const course = await getCourse(slug, locale);
  if (!course) notFound();
  const day = (value: string) => { const date = bakuDate(value); return `${date.day} ${common(`months.${date.month}`)} ${date.year}`; };
  const lang = course.translated ? undefined : 'az';
  const facts = [course.price !== null && [t('priceLabel'), course.price ? t('price', { price: formatAzn(course.price) }) : t('free')], course.ageFrom !== null && [t('age'), t('ageFrom', { age: course.ageFrom })]].filter(Boolean) as [string, string][];
  return (
    <SiteShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ '@context': 'https://schema.org', '@type': 'Course', name: course.title, description: course.summary, url: urlOf(`/kurslar/${course.slug}`, locale), provider: { '@type': 'Organization', name: common('meta.brand') } }) }} />
      <Link href="/kurslar" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">{t('all')}</Link>
      <div lang={lang}><h1 className="mt-4 max-w-[18ch] text-5xl break-words sm:text-7xl">{course.title}</h1><p className="mt-5 max-w-[60ch] text-xl">{course.summary}</p></div>
      {lang && <Notice className="mt-6 w-fit">{t('untranslated')}</Notice>}
      <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-[1fr_22rem]">
        <aside className="grid content-start gap-6 lg:order-last lg:sticky lg:top-6 lg:self-start">
          {facts.length > 0 && <dl className="border-b border-line">{facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-t border-line py-3"><dt className="text-muted">{name}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>}
          <Button asChild className="w-full"><a href="#apply">{t('apply')}</a></Button>
        </aside>
        <div className="min-w-0">
          {course.cover && <Picture image={course.cover} alt={course.cover.alt} eager sizes="(min-width: 1024px) 65vw, 100vw" className="mb-8 max-h-[34rem] w-full object-cover" />}
          {course.body && <section className={part} lang={lang}><h2 className={heading}>{t('about')}</h2><Prose text={course.body} /></section>}
          {course.program.length > 0 && <section className={part} lang={lang}><h2 className={heading}>{t('program')}</h2><ol className="border-b border-line">{course.program.map((topic, index) => <li key={index} className="grid grid-cols-[3rem_1fr] border-t border-line py-3 text-lg"><span className="nums text-muted">{index + 1}</span><span>{topic}</span></li>)}</ol></section>}
          {course.groups.length > 0 && (
            <section className={part}>
              <h2 className={heading}>{t('groups')}</h2>
              <ul className="border-b border-line">
                {course.groups.map((group, index) => (
                  <li key={index} className="grid gap-x-8 gap-y-1 border-t border-line py-4 sm:grid-cols-[14rem_1fr]">
                    <p className="font-semibold"><time dateTime={group.startsOn}>{day(group.startsOn)}</time> – <time dateTime={group.endsOn}>{day(group.endsOn)}</time></p>
                    <div><p>{group.schedule.map((rule) => `${common(`weekdayShort.${String(rule.weekday) as '1'}`)} ${rule.start}–${rule.end}`).join(', ')}</p>{group.teachers.length > 0 && <p className="text-muted">{t('teachers')}: {group.teachers.join(', ')}</p>}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {course.certificates && <section className={part}><h2 className={heading}>{t('certificate')}</h2><p className="max-w-[65ch] text-lg">{t('certificateText', { pass: `${course.certificates.pass}%`, diploma: `${course.certificates.diploma}%` })}</p></section>}
          <section id="apply" className={part}><h2 className={heading}>{t('apply')}</h2><p className="mb-6 max-w-[60ch] text-lg">{t('applyText')}</p><ApplicationForm slug={course.slug} /></section>
        </div>
      </div>
    </SiteShell>
  );
}
