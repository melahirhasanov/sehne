'use client';

import { bakuMonth, GRADE_CATEGORIES, type Journal, showScore, type WorkCell, type WorkRow } from '@sehne/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { SelectField } from '../ui/field';
import { Empty } from '../ui/table';

const HEAD = 'min-w-28 max-w-44 border-b-2 border-line px-3 py-3 text-left align-bottom font-semibold break-words';
const SIDE = 'sticky left-0 z-10 min-w-36 max-w-52 bg-bg pr-3 text-left sm:min-w-52';

export function JournalTable({ data, studentHref, workHref, lessonHref, onMonth, busy }: { data: Journal; /** Seçilən ayın Excel faylı */ onMonth?: (month: string) => void; busy?: boolean; studentHref: (id: string) => string; workHref?: (work: WorkRow) => string; lessonHref?: (id: string) => string }) {
  const course = useCourse();
  const { t } = course;
  const { day } = useDates();
  const [view, setView] = useState<'grades' | 'attendance'>('grades');
  const months = useTranslations('months');
  const all = [...new Set(data.lessons.map((lesson) => bakuMonth(lesson.startsAt)))].sort();
  const [month, setMonth] = useState('');
  const shown = month ? data.lessons.filter((lesson) => bakuMonth(lesson.startsAt) === month) : data.lessons;
  const { scale } = data.group;
  const show = (percent: number | null) => (percent === null ? <span className="text-muted">–</span> : showScore(percent, scale));
  const cell = (item: WorkCell) => (item.state === 'graded' ? <span className={item.late ? 'underline decoration-dotted' : undefined}>{show(item.percent)}{item.late && <span className="sr-only">, {t('late')}</span>}</span> : item.state === 'missing' ? <span className="text-bad">{t('short.missing')}</span> : <span className={cn(item.state === 'pending' ? 'text-warn' : 'text-muted')}>{t(`short.${item.state}`)}</span>);
  const head = (text: string, note: string, href?: string) => <>{href ? <Link href={href} className="inline-flex min-h-11 items-end hover:underline">{text}</Link> : text}<span className="block font-normal text-muted">{note}</span></>;
  if (!data.rows.length) return <Empty title={t('noStudents')} text={t('noStudentsText')} />;
  return (
    <div className="grid gap-6">
      <p className="text-lg">{t('groupAverage', { score: course.score(data.average, scale) })}</p>
      <Choice legend={t('view')} name="view" value={view} onChange={setView} options={[{ value: 'grades', label: t('grades') }, { value: 'attendance', label: t('categories.ATTENDANCE') }]} />
      {view === 'attendance' && all.length > 0 && <div className="flex flex-wrap items-end gap-3"><SelectField label={t('month')} value={month} onChange={(event) => setMonth(event.target.value)}><option value="">{t('allMonths')}</option>{all.map((item) => <option key={item} value={item}>{months(String(Number(item.slice(5))) as '1')} {item.slice(0, 4)}</option>)}</SelectField>{month && onMonth && <Button variant="secondary" loading={busy} onClick={() => onMonth(month)}>{t('monthExcel')}</Button>}</div>}
      {view === 'attendance' && !data.lessons.length ? <Empty title={t('noPast')} text={t('noPastText')} /> : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t(view === 'grades' ? 'grades' : 'categories.ATTENDANCE')}>
          <table>
            <thead>
              <tr>
                <th scope="col" className={cn(SIDE, 'border-b-2 border-line py-3 align-bottom font-semibold')}>{t('student')}</th>
                {view === 'grades' ? (
                  <>
                    <th scope="col" className={HEAD}>{t('average')}</th>
                    {GRADE_CATEGORIES.map((key) => <th key={key} scope="col" className={HEAD}>{head(course.category(key), `${data.group.weights[key]}%`)}</th>)}
                    {data.works.map((work) => <th key={work.id} scope="col" className={HEAD}>{head(work.title, day(work.dueAt), workHref?.(work))}</th>)}
                  </>
                ) : shown.map((lesson) => <th key={lesson.id} scope="col" className={HEAD}>{head(day(lesson.startsAt), lesson.topic, lessonHref?.(lesson.id))}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.student.id}>
                  <th scope="row" className={cn(SIDE, 'border-b border-line font-semibold')}><Link href={studentHref(row.student.id)} className="inline-flex min-h-12 items-center break-words hover:underline">{row.student.name}</Link></th>
                  {view === 'grades' ? (
                    <>
                      <td className="border-b border-line px-3 text-lg font-bold">{show(row.average)}</td>
                      {GRADE_CATEGORIES.map((key) => <td key={key} className="border-b border-line px-3">{show(row.categories[key])}</td>)}
                      {data.works.map((work) => <td key={work.id} className="border-b border-line px-3">{cell(row.works[work.id]!)}</td>)}
                    </>
                  ) : shown.map((lesson) => <td key={lesson.id} className="border-b border-line px-3">{row.attendance[lesson.id] ? <span className={row.attendance[lesson.id] === 'ABSENT' ? 'text-bad' : undefined}>{course.state(row.attendance[lesson.id]!)}</span> : <span className="text-muted">–</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
