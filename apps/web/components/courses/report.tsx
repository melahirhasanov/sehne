'use client';

import type { GradeReport } from '@sehne/shared';
import { useCourse } from '@/lib/use-course';
import { useDates } from '@/lib/use-dates';
import { Section } from '../shell';
import { LIST, ROW, StateTag } from './parts';
import { ProgressChart } from './progress-chart';

/** Balın necə alındığı: ortalama, çəkilər və hər nəticə. Müəllim, şagird, valideyn və admin eyni səhifəni görür. */
export function Report({ data }: { data: GradeReport }) {
  const course = useCourse();
  const { t } = course;
  const { day } = useDates();
  const { scale } = data.group;
  const counted = data.categories.filter((item) => item.score !== null && item.weight > 0);
  const total = counted.reduce((sum, item) => sum + item.weight, 0);
  return (
    <>
      <Section title={t('average')} text={t('averageText')}>
        <p className="display nums text-6xl">{course.score(data.average, scale)}</p>
        <p className="mt-3 text-muted">{data.groupAverage === null ? t('groupHidden') : t('groupAverage', { score: course.score(data.groupAverage, scale) })}</p>
      </Section>
      <Section title={t('progress')}><ProgressChart progress={data.progress} scale={scale} /></Section>
      <Section title={t('howCounted')} text={total && total < 100 ? t('partWeights', { total }) : undefined}>
        <div className="grid gap-8">
          {data.categories.map((item) => (
            <div key={item.category}>
              <h3 className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-xl"><span>{course.category(item.category)} <span className="nums font-body text-base font-normal tracking-normal text-muted">{t('weight', { weight: item.weight })}</span></span><span className="nums font-body text-lg font-bold tracking-normal">{course.score(item.score, scale)}</span></h3>
              {!item.results.length ? <p className="mt-2 text-muted">{t('noResults')}</p> : (
                <ul className={`mt-3 ${LIST}`}>
                  {item.results.map((result) => (
                    <li key={result.id} className={ROW}>
                      <div className="min-w-0"><p className="font-semibold break-words">{result.title || t('noTopic')}</p><p className="text-muted">{day(result.at)}</p></div>
                      <p className="flex flex-wrap items-center gap-x-4"><StateTag state={result.state} />{result.points !== null && result.maxPoints !== null && <span className="nums text-muted">{t('points', { points: course.points(result.points), max: course.points(result.maxPoints) })}</span>}<span className="nums min-w-20 text-right font-semibold">{result.percent === null ? <span className="font-normal text-muted">{t('notCounted')}</span> : course.score(result.percent, scale)}</span></p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
