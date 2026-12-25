import type { Metadata } from 'next';
import NextLink from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { CourseList } from '@/components/site/course-list';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Empty } from '@/components/ui/table';
import { pageMeta } from '@/lib/seo';
import { getCourses } from '@/lib/site-api';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('courses'), getLocale()]);
  return pageMeta({ href: '/kurslar', locale, title: t('title'), description: t('description') });
}

export default async function Page() {
  const [t, locale] = await Promise.all([getTranslations('courses'), getLocale()]);
  const courses = await getCourses(locale);
  return (
    <SiteShell>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div><h1 className="text-5xl sm:text-7xl">{t('title')}</h1><p className="mt-5 max-w-[52ch] text-xl">{t('text')}</p></div>
        <Button asChild variant="secondary"><NextLink href="/daxil-ol">{t('login')}</NextLink></Button>
      </div>
      <div className="mt-10">{courses.length ? <CourseList courses={courses} /> : <Empty title={t('empty')} text={t('emptyText')} />}</div>
    </SiteShell>
  );
}
