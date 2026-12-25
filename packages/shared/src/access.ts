export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'EVENT_MANAGER',
  'CHECKIN_STAFF',
  'COURSE_MANAGER',
  'ACCOUNTANT',
  'CONTENT_EDITOR',
  'TEACHER',
  'STUDENT',
  'PARENT',
] as const;
export type Role = (typeof ROLES)[number];

/** Saytın bağlı bölmələri. Hər rol yalnız öz bölməsinə girir. */
export const AREAS = ['admin', 'teacher', 'student', 'parent'] as const;
export type Area = (typeof AREAS)[number];

const AREA_OF: Partial<Record<Role, Area>> = { TEACHER: 'teacher', STUDENT: 'student', PARENT: 'parent' };
export const areaOf = (role: Role): Area => AREA_OF[role] ?? 'admin';
export const areasOf = (roles: readonly Role[]): Area[] => AREAS.filter((area) => roles.some((role) => areaOf(role) === area));

/** İcazələri paneldən dəyişilə bilən işçi rolları. Super admin həmişə hər şeyi edir. */
export const STAFF_ROLES = ROLES.filter((role) => areaOf(role) === 'admin' && role !== 'SUPER_ADMIN');

/** Yeni bölmə qurulanda onun açarı buraya əlavə olunur. */
export const PERMISSIONS = [
  'user.read',
  'user.create',
  'user.update',
  'user.roles',
  'user.block',
  'user.sessions',
  'audit.read',
  'event.read',
  'event.edit',
  'event.publish',
  'event.delete',
  'guest.edit',
  'guest.private',
  'venue.edit',
  'ticket.edit',
  'ticket.checkin',
  'order.read',
  'order.manage',
  'payment.refund',
  'signing.run',
  'request.manage',
  'course.edit',
  'journal.read',
  'event.live',
  'meeting.run',
  'certificate.manage',
  'content.edit',
  'finance.read',
  'finance.manage',
  'notice.send',
  'user.view_as',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_PERMISSIONS: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: [],
  ADMIN: PERMISSIONS,
  EVENT_MANAGER: ['event.read', 'event.edit', 'event.publish', 'event.delete', 'guest.edit', 'guest.private', 'venue.edit', 'ticket.edit', 'ticket.checkin', 'order.read', 'order.manage', 'payment.refund', 'signing.run', 'request.manage', 'event.live', 'meeting.run', 'certificate.manage'],
  CHECKIN_STAFF: ['ticket.checkin', 'signing.run'],
  COURSE_MANAGER: ['user.read', 'user.create', 'user.update', 'course.edit', 'journal.read', 'meeting.run', 'certificate.manage', 'notice.send'],
  ACCOUNTANT: ['order.read', 'payment.refund', 'finance.read', 'finance.manage'],
  CONTENT_EDITOR: ['event.read', 'event.edit', 'guest.edit', 'content.edit'],
  TEACHER: [],
  STUDENT: [],
  PARENT: [],
};

/**
 * Bu rolları olan şəxs həmin rolu verə və ya həmin rolda olan hesabı idarə edə bilərmi?
 * Admin hesablarına yalnız super admin toxunur, admin olmayan işçi isə yalnız şagird və valideynlə işləyir.
 */
export function canManageRole(actorRoles: readonly Role[], role: Role): boolean {
  if (actorRoles.includes('SUPER_ADMIN')) return true;
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return false;
  return actorRoles.includes('ADMIN') || role === 'STUDENT' || role === 'PARENT';
}

/** İki mərhələli giriş müəllim və bütün işçilər üçün məcburidir. */
export const needsMfa = (roles: readonly Role[]) => roles.some((role) => ['admin', 'teacher'].includes(areaOf(role)));
