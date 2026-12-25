import { type AttendanceStatus, ATTENDANCE_STATUSES, type AttentionReason, type GradeCategory, type GradeScale, SCALE_MAX, showScore, type WorkState } from '@sehne/shared';
import { useTranslations } from 'next-intl';

const isAttendance = (value: string): value is AttendanceStatus => (ATTENDANCE_STATUSES as readonly string[]).includes(value);

export function useCourse() {
  const t = useTranslations('course');
  const category = (value: GradeCategory) => t(`categories.${value}`);
  const state = (value: WorkState | AttendanceStatus) => (isAttendance(value) ? t(`attendance.${value}`) : t(`states.${value}`));
  const reason = ({ kind, count }: AttentionReason) => t(`reasons.${kind}`, { count });
  /** "4,3 / 5" */
  const score = (percent: number | null, scale: GradeScale) => (percent === null ? t('noScore') : t('scoreOf', { score: showScore(percent, scale), max: SCALE_MAX[scale] }));
  const points = (value: number) => String(value).replace('.', ',');
  const size = (bytes: number) => (bytes < 1024 * 1024 ? t('kb', { size: Math.max(1, Math.round(bytes / 1024)) }) : t('mb', { size: points(Math.round((bytes / 1024 / 1024) * 10) / 10) }));
  return { t, category, state, reason, score, points, size };
}
