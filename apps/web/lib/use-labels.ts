import { type AuditAction, type Permission, PERMISSIONS, REQUEST_STATUSES, type RequestStatus, type Role, ROLES } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { bakuDate } from './baku-date';

const key = (value: string) => value.replaceAll('.', '_');

export function useLabels() {
  const t = useTranslations();
  const role = (value: Role) => t(`roles.${value}`);
  const permission = (value: Permission) => t(`permissions.${key(value)}` as 'permissions.user_read');
  const action = (value: AuditAction) => t(`audit.actions.${key(value)}` as 'audit.actions.auth_login');
  const dateTime = (iso: string) => {
    const date = bakuDate(iso);
    return `${date.day} ${t(`months.${date.month}`)} ${date.year}, ${date.time}`;
  };
  /** Jurnaldakı köhnə və yeni dəyəri oxunaqlı edir. */
  const value = (data: unknown): string => {
    if (data === null || data === undefined) return '';
    if (Array.isArray(data)) {
      if (!data.length) return t('audit.nothing');
      return data.map((item) => value(item)).join(', ');
    }
    if (typeof data === 'boolean') return data ? t('audit.yes') : t('audit.no');
    if (typeof data === 'object' && 'slots' in data) {
      const { slots, arrivedOnly } = data as { slots: { startsAt: string; endsAt: string; capacity: number }[]; arrivedOnly?: boolean };
      const list = slots.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt)).map((slot) => t('audit.slot', { from: dateTime(slot.startsAt), to: bakuDate(slot.endsAt).time, count: slot.capacity }));
      return [list.join(', ') || t('audit.nothing'), arrivedOnly !== undefined && t(arrivedOnly ? 'audit.arrivedOnly' : 'audit.arrivedAny')].filter(Boolean).join(', ');
    }
    if (typeof data === 'object' && 'photos' in data) {
      const { visible, ...counts } = data as { visible: boolean; photos: number; videos: number; files: number };
      return `${t('audit.archive', counts)}, ${t(visible ? 'audit.shown' : 'audit.hidden')}`;
    }
    if (typeof data === 'object') return Object.values(data).map(value).filter(Boolean).join(', ');
    const text = String(data);
    if ((ROLES as readonly string[]).includes(text)) return role(text as Role);
    if ((PERMISSIONS as readonly string[]).includes(text)) return permission(text as Permission);
    if ((REQUEST_STATUSES as readonly string[]).includes(text)) return t(`adminRequests.statuses.${text as RequestStatus}`);
    if (text === 'EXCUSED' || text === 'PRESENT' || text === 'LATE' || text === 'LEFT_EARLY' || text === 'ABSENT') return t(`course.attendance.${text}`);
    if (text === 'NONE') return t('audit.NONE');
    if (text === 'INVITE' || text === 'RESET') return t(`audit.${text}`);
    if (/^\d{4}-\d\d-\d\dT/.test(text)) return dateTime(text);
    if (/^[0-9a-f]{8}-/.test(text)) return text.slice(-6);
    return text.length > 160 ? `${text.slice(0, 160)}...` : text;
  };
  return { role, permission, action, dateTime, value };
}
