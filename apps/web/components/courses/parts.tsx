'use client';

import type { AgendaLesson, AttendanceStatus, GradeScale, LessonRow, StudentWorkRow, WorkState } from '@sehne/shared';
import { Check, Circle, CircleAlert, Clock, Minus, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { useLabels } from '@/lib/use-labels';
import { workHref } from '@/lib/use-quiz';
import { Button } from '../ui/button';

export const LIST = 'border-t border-line';
export const ROW = 'flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-3';

const LOOK: Record<WorkState | AttendanceStatus, { icon: typeof Check; style: string }> = {
  open: { icon: Circle, style: '' }, pending: { icon: Clock, style: 'text-warn' }, returned: { icon: Undo2, style: 'text-warn' }, graded: { icon: Check, style: 'text-good' }, missing: { icon: CircleAlert, style: 'text-bad' }, excused: { icon: Minus, style: 'text-muted' }, skipped: { icon: Minus, style: 'text-muted' },
  PRESENT: { icon: Check, style: 'text-good' }, LATE: { icon: Clock, style: 'text-warn' }, LEFT_EARLY: { icon: Undo2, style: 'text-warn' }, ABSENT: { icon: CircleAlert, style: 'text-bad' }, EXCUSED: { icon: Minus, style: 'text-muted' },
};
export function StateTag({ state, late }: { state: WorkState | AttendanceStatus; late?: boolean }) {
  const course = useCourse();
  const { icon: Icon, style } = LOOK[state];
  return <span className={cn('inline-flex items-center gap-1.5 font-medium', style)}><Icon aria-hidden className="size-4 shrink-0" />{course.state(state)}{late && `, ${course.t('late')}`}</span>;
}

/** Müəllimin mətni: sətirlər saxlanır, linklər açılır. */
export function LongText({ children, className }: { children: string; className?: string }) {
  return <p className={cn('max-w-[70ch] break-words whitespace-pre-line', className)}>{children.split(/(https?:\/\/[^\s<>"]+)/).map((part, index) => <Fragment key={index}>{index % 2 ? <a href={part} target="_blank" rel="noreferrer" className="underline">{part}</a> : part}</Fragment>)}</p>;
}

export function Tabs({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="mb-8 flex flex-wrap gap-x-1 border-b border-line">
      {items.map(({ href, label: name }) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className="-mb-px inline-flex min-h-12 items-center border-b-3 border-transparent px-3 font-medium hover:underline aria-[current=page]:border-accent aria-[current=page]:font-bold aria-[current=page]:no-underline">{name}</Link>)}
    </nav>
  );
}

export function LessonItem({ lesson, group, href, children }: { lesson: LessonRow; group?: string; href?: string; children?: ReactNode }) {
  const { t } = useCourse();
  const { range, weekday } = useDates();
  const title = lesson.topic || t('noTopic');
  return (
    <li className={ROW}>
      <div className="min-w-0">
        <p className={cn('text-lg font-semibold break-words', lesson.cancelled && 'line-through')}>{href ? <Link href={href} className="inline-flex min-h-11 items-center hover:underline">{title}</Link> : title}</p>
        <p className="text-muted">{weekday(lesson.startsAt)}, {range(lesson.startsAt, lesson.endsAt)}{lesson.place && `, ${lesson.place}`}{group && `. ${group}`}</p>
        {lesson.note && <LongText className="mt-2">{lesson.note}</LongText>}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {lesson.cancelled && <span className="font-medium text-bad">{t('cancelled')}</span>}
        {lesson.attendance && <StateTag state={lesson.attendance} />}
        {children}
        {lesson.live && <Button asChild><Link href={`/otaq/${lesson.id}`}>{t('joinLesson')}</Link></Button>}
        {lesson.link && !lesson.live && !lesson.cancelled && <Button asChild variant="secondary"><a href={lesson.link} target="_blank" rel="noreferrer">{t('joinLesson')}</a></Button>}
      </div>
    </li>
  );
}
export function Agenda({ lessons, href }: { lessons: AgendaLesson[]; href?: (lesson: AgendaLesson) => string }) {
  const { t } = useCourse();
  return lessons.length ? <ul className={LIST}>{lessons.map((lesson) => <LessonItem key={lesson.id} lesson={lesson} group={lesson.group.name} href={href?.(lesson)} />)}</ul> : <p className="text-muted">{t('noAgenda')}</p>;
}

/** Şagirdin işləri. Valideyndə link yoxdur. */
export function Works({ works, link, showGroup, scale }: { works: StudentWorkRow[]; link?: boolean; showGroup?: boolean; scale?: GradeScale }) {
  const course = useCourse();
  const { dateTime } = useLabels();
  return (
    <ul className={LIST}>
      {works.map((work) => (
        <li key={work.id} className={ROW}>
          <div className="min-w-0">
            <p className="text-lg font-semibold break-words">{link ? <Link href={workHref('sagird', work)} className="inline-flex min-h-11 items-center hover:underline">{work.title}</Link> : work.title}</p>
            <p className="text-muted">{course.category(work.category)}{showGroup && `, ${work.group.name}`}. {course.t(work.quiz === 'LIVE' ? 'held' : 'due', { date: dateTime(work.dueAt) })}</p>
          </div>
          <p className="flex flex-wrap items-center gap-4"><StateTag state={work.state} late={work.late} />{scale && work.percent !== null && <span className="nums text-lg font-semibold">{course.score(work.percent, scale)}</span>}</p>
        </li>
      ))}
    </ul>
  );
}
