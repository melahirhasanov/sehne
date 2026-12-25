'use client';

import { GRADE_CATEGORIES, GRADE_SCALES, type GradePolicy } from '@sehne/shared';
import { useCourse } from '@/lib/use-course';
import type { Errors } from '@/lib/use-draft';
import { Choice } from '../ui/choice';
import { Notice } from '../ui/notice';
import { NumberField } from '../ui/number-field';

const MARKS = ['PRESENT', 'LATE', 'LEFT_EARLY', 'ABSENT'] as const;

export function PolicyFields({ value, onChange, errors, prefix = '' }: { value: GradePolicy; onChange: (value: GradePolicy) => void; errors: Errors; prefix?: string }) {
  const course = useCourse();
  const { t } = course;
  // Boş sahə yadda saxlananda "Rəqəm yaz" verir.
  const number = (item: number | null) => item ?? Number.NaN;
  const sum = GRADE_CATEGORIES.reduce((total, key) => total + (value.weights[key] || 0), 0);
  return (
    <div className="grid gap-8">
      <Choice legend={t('scale')} name={`${prefix}scale`} value={value.scale} onChange={(scale) => onChange({ ...value, scale })} options={GRADE_SCALES.map((scale) => ({ value: scale, label: t(`scales.${scale}`) }))} />
      <fieldset className="grid gap-4">
        <legend className="mb-1 font-medium">{t('weights')}</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{GRADE_CATEGORIES.map((key) => <NumberField key={key} label={course.category(key)} value={value.weights[key]} error={errors[`${prefix}weights.${key}`]} onChange={(next) => onChange({ ...value, weights: { ...value.weights, [key]: number(next) } })} />)}</div>
        <p role="status" className={sum === 100 ? 'nums text-muted' : 'nums font-medium text-bad'}>{sum === 100 ? t('weightOk') : t('weightSum', { sum })}</p>
        {errors[`${prefix}weights`] && <Notice tone="bad">{errors[`${prefix}weights`]}</Notice>}
      </fieldset>
      <fieldset className="grid gap-4">
        <legend className="mb-1 font-medium">{t('attendanceScores')}</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{MARKS.map((key) => <NumberField key={key} label={course.state(key)} value={value.attendance[key]} error={errors[`${prefix}attendance.${key}`]} onChange={(next) => onChange({ ...value, attendance: { ...value.attendance, [key]: number(next) } })} />)}</div>
        <p className="text-muted">{t('excusedHint')}</p>
      </fieldset>
      <fieldset className="grid gap-4">
        <legend className="mb-1 font-medium">{t('presenceRules')}</legend>
        <div className="grid gap-4 sm:grid-cols-3">{(['absentBelow', 'lateAfter', 'leftBelow'] as const).map((key) => <NumberField key={key} label={t(`presence.${key}`)} value={value.presence[key]} error={errors[`${prefix}presence.${key}`]} onChange={(next) => onChange({ ...value, presence: { ...value.presence, [key]: number(next) } })} />)}</div>
        <p className="text-muted">{t('presenceHint')}</p>
      </fieldset>
    </div>
  );
}
