import { z } from 'zod';
import { type Area, PERMISSIONS, type Permission, ROLES, type Role } from './access.js';

export const PASSWORD_MIN = 10;
const COMMON = ['1234567890', 'qwertyuiop', 'password12', 'azerbaycan', 'azərbaycan', 'salamsalam', '1111111111', '0000000000', 'password123', 'qwerty12345'];

const email = z.string().trim().toLowerCase().max(254, 'E-poçt çox uzundur').pipe(z.email('E-poçtu tam yaz, məsələn ad@mail.com'));
const name = z.string().trim().min(2, 'Ad və soyadı yaz').max(100, 'Ad 100 hərfdən qısa olmalıdır');
const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Şifrə ən azı ${PASSWORD_MIN} simvol olmalıdır`)
  .max(128, 'Şifrə 128 simvoldan qısa olmalıdır')
  .refine((value) => !COMMON.includes(value.toLowerCase()), 'Bu şifrə çox işlənir, başqasını seç');
const roles = z.array(z.enum(ROLES)).min(1, 'Ən azı bir rol seç').transform((list) => [...new Set(list)]);

export const loginSchema = z.object({ email, password: z.string().min(1, 'Şifrəni yaz').max(128, 'Şifrə çox uzundur') });
export const codeSchema = z.object({ code: z.string().trim().min(6, 'Kodu tam yaz').max(20, 'Kod çox uzundur') });
export const forgotSchema = z.object({ email });
export const tokenSchema = z.object({ token: z.string().min(20).max(100) });
export const setPasswordSchema = tokenSchema.extend({ password: newPassword });
export const newPasswordSchema = z.object({ password: newPassword });
export const changePasswordSchema = z.object({ current: z.string().min(1, 'Hazırkı şifrəni yaz').max(128), password: newPassword });
export const confirmPasswordSchema = z.object({ password: z.string().min(1, 'Şifrəni yaz').max(128) });

export const createUserSchema = z.object({ name, email, roles });
export const updateUserSchema = z.object({ name });
/** Geri qayıtmayan silmə: hesabın e-poçtu yazılaraq təsdiqlənir. */
export const eraseUserSchema = z.object({ email: z.string().trim().toLowerCase().max(200) });
export const setRolesSchema = z.object({ roles });
export const setChildrenSchema = z.object({ studentIds: z.array(z.uuid()).max(20) });
export const setPermissionsSchema = z.object({ permissions: z.array(z.enum(PERMISSIONS)).transform((list) => [...new Set(list)]) });

const page = z.coerce.number().int().min(1).max(100_000).default(1);
export const USER_STATUSES = ['active', 'invited', 'blocked'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const usersQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  page,
});

export const AUDIT_ACTIONS = [
  'auth.login',
  'auth.login_failed',
  'auth.refresh_reuse',
  'auth.password_set',
  'auth.password_changed',
  'auth.mfa_enabled',
  'auth.mfa_disabled',
  'user.created',
  'user.updated',
  'user.roles_changed',
  'user.children_changed',
  'user.blocked',
  'user.unblocked',
  'user.link_sent',
  'user.sessions_revoked',
  'user.mfa_reset',
  'role.permissions_changed',
  'event.created',
  'event.updated',
  'event.published',
  'event.unpublished',
  'event.cancelled',
  'event.deleted',
  'event.restored',
  'guest.created',
  'guest.updated',
  'guest.private_updated',
  'guest.deleted',
  'venue.created',
  'venue.updated',
  'venue.deleted',
  'type.created',
  'type.updated',
  'type.deleted',
  'ticket.sales_updated',
  'ticket.invite_renewed',
  'ticket.checkin_undone',
  'promo.created',
  'promo.updated',
  'promo.deleted',
  'waitlist.removed',
  'order.approved',
  'order.rejected',
  'order.resent',
  'order.refunded',
  'order.refund_rejected',
  'signing.updated',
  'signing.removed',
  'archive.updated',
  'request.status_changed',
  'request.deleted',
  'course.created',
  'course.updated',
  'group.created',
  'group.updated',
  'group.policy_changed',
  'group.code_changed',
  'group.student_added',
  'group.student_joined',
  'group.student_removed',
  'assignment.deleted',
  'grade.changed',
  'quiz.student_changed',
  'attendance.changed',
  'recording.started',
  'recording.deleted',
  'recording.consent',
  'room.removed',
  'user.viewed_as',
  'user.data_exported',
  'user.erased',
  'user.imported',
  'live.settings',
  'live.question_hidden',
  'meeting.created',
  'meeting.updated',
  'meeting.deleted',
  'meeting.guest_removed',
  'certificate.issued',
  'certificate.revoked',
  'certificate.rules',
  'course.page',
  'application.status',
  'fee.changed',
  'invoice.cash',
  'invoice.cancelled',
  'invoice.refunded',
  'home.updated',
  'site.settings',
  'page.created',
  'page.updated',
  'page.deleted',
  'trash.restored',
  'notice.sent',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const auditQuerySchema = z.object({ action: z.enum(AUDIT_ACTIONS).optional(), userId: z.uuid().optional(), page });

/** ready: girib. mfa: kod gözlənilir. mfa_setup: iki mərhələli giriş məcburidir, hələ qurulmayıb. */
export type SessionState = 'ready' | 'mfa' | 'mfa_setup';
export type Me = {
  state: SessionState;
  id: string;
  name: string;
  email: string;
  roles: Role[];
  areas: Area[];
  permissions: (Permission | 'role.manage')[];
  mfaEnabled: boolean;
  mfaRequired: boolean;
  /** Admin bu hesaba yalnız baxır */
  viewer: { name: string } | null;
};
export type DeviceSession = { id: string; userAgent: string; ip: string; createdAt: string; lastSeenAt: string; current: boolean };
export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };
export type UserRow = { id: string; name: string; email: string; roles: Role[]; status: UserStatus; lastLoginAt: string | null };
export type PersonRef = { id: string; name: string };
export type UserDetail = UserRow & { createdAt: string; mfaEnabled: boolean; activeSessions: number; manageable: boolean; children: PersonRef[]; parents: PersonRef[] };
export type AuditRow = { id: string; at: string; action: AuditAction; actor: PersonRef | null; target: string | null; before: unknown; after: unknown; ip: string };
export type RoleRow = { key: Role; permissions: Permission[]; users: number; editable: boolean };
export type Overview = { active: number; invited: number; blocked: number; byRole: { role: Role; users: number }[] };
