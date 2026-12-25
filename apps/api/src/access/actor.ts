import { areasOf, canManageRole, needsMfa, type Permission, PERMISSIONS, type Role, type SessionState } from '@sehne/shared';
import type { Prisma } from '../generated/prisma/client.js';

export const ACTOR_INCLUDE = { user: { include: { roles: { include: { role: true } } } } } satisfies Prisma.SessionInclude;
type SessionWithUser = Prisma.SessionGetPayload<{ include: typeof ACTOR_INCLUDE }>;

export type Grant = Permission | 'role.manage';
export type Actor = {
  id: string;
  name: string;
  email: string;
  sessionId: string;
  roles: Role[];
  permissions: Set<Grant>;
  mfaEnabled: boolean;
  state: SessionState;
  ip: string;
  /** Admin bu hesaba baxır: yalnız oxumaq olur. */
  viewer: { id: string; name: string } | null;
};

export const isLive = (session: SessionWithUser) => !session.revokedAt && session.expiresAt > new Date() && !session.user.blockedAt;

export function toActor(session: SessionWithUser, ip: string, mfaEnforced: boolean): Actor {
  const { user } = session;
  const roles = user.roles.map((item) => item.roleKey as Role);
  // Bazada köhnə, artıq olmayan açar qalsa, nəzərə alınmır.
  const granted = user.roles.flatMap((item) => item.role.permissions).filter((key): key is Permission => (PERMISSIONS as readonly string[]).includes(key));
  const mfaEnabled = user.mfaEnabledAt !== null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    sessionId: session.id,
    roles,
    permissions: new Set<Grant>(roles.includes('SUPER_ADMIN') ? [...PERMISSIONS, 'role.manage'] : granted),
    mfaEnabled,
    state: session.mfaPending ? 'mfa' : mfaEnforced && needsMfa(roles) && !mfaEnabled ? 'mfa_setup' : 'ready',
    ip,
    viewer: null,
  };
}

export const isAdmin = (actor: Actor) => actor.roles.includes('SUPER_ADMIN') || actor.roles.includes('ADMIN');
export const canManageAll = (actor: Actor, roles: readonly Role[]) => roles.every((role) => canManageRole(actor.roles, role));
export const actorAreas = (actor: Actor) => areasOf(actor.roles);
