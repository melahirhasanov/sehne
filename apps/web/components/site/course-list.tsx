import { type CourseCard, formatAzn } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useDates } from '@/lib/use-dates';
import { Picture } from '../ui/picture';
import { LinkPending } from './link-pending';

export function CourseList({ courses, level = 'h2' }: { courses: CourseCard[]; level?: 'h2' | 'h3' }) {
  const t = useTranslations('courses');
  const { day } = useDates();
  const now = new Date().toISOString().slice(0, 10);
  const Heading = level;
  return (
    <ul className="border-b border-line">
      {courses.map((course) => (
        <li key={course.slug} className="group relative grid items-start gap-x-8 gap-y-3 border-t border-line py-5 hover:bg-surface sm:grid-cols-[11rem_1fr] lg:grid-cols-[11rem_1fr_14rem]">
          {course.cover ? <Picture image={course.cover} alt="" sizes="11rem" className="aspect-[4/3] w-44 object-cover" /> : <span aria-hidden className="display hidden aspect-[4/3] w-44 place-items-center bg-surface text-6xl text-muted sm:grid">{course.title[0]}</span>}
          <div className="min-w-0"><Heading className="text-3xl break-words sm:text-4xl"><Link href={`/kurslar/${course.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2">{course.title}<LinkPending /></Link></Heading><p className="mt-2 max-w-[60ch]">{course.summary}</p></div>
          <p className="text-muted sm:col-start-2 lg:col-start-3 lg:pr-3 lg:text-right">{course.price !== null && <strong className="block text-lg text-ink">{course.price ? t('price', { price: formatAzn(course.price) }) : t('free')}</strong>}{!course.startsOn ? t('noGroup') : course.startsOn > now ? t('starts', { date: day(course.startsOn) }) : t('running')}{course.ageFrom !== null && <><br />{t('age')}: {t('ageFrom', { age: course.ageFrom })}</>}</p>
        </li>
      ))}
    </ul>
  );
}
