import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fail, forbidden } from '../common/fail.js';
import { SessionService } from '../auth/session.service.js';
import { ACCESS_RULE, type AccessRule, type ActorRequest } from './access.decorators.js';
import { actorAreas } from './actor.js';

/** Bütün API-nin qapısı. Qaydası yazılmamış ünvan bağlıdır, yəni unudulan yoxlama deşik yaratmır. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [context.getHandler(), context.getClass()]);
    if (rule?.type === 'public') return true;

    const request = context.switchToHttp().getRequest<ActorRequest>();
    const actor = await this.sessions.authenticate(request);
    if (!actor) throw fail(401, 'UNAUTHENTICATED', 'Əvvəlcə hesabına daxil ol');
    if (!rule) throw forbidden();
    if (actor.viewer && !['GET', 'HEAD'].includes(request.method) && !request.path.endsWith('/auth/view-as')) throw fail(403, 'VIEW_ONLY', 'Başqasının hesabına yalnız baxmaq olur');

    const states = rule.type === 'signedIn' ? rule.states : ['ready'];
    if (!states.includes(actor.state)) {
      if (actor.state === 'mfa') throw fail(403, 'MFA_REQUIRED', 'Təsdiq kodunu yaz');
      if (actor.state === 'mfa_setup') throw fail(403, 'MFA_SETUP_REQUIRED', 'Əvvəlcə iki mərhələli girişi qur');
      throw forbidden();
    }
    if (rule.type === 'area' && !actorAreas(actor).includes(rule.area)) throw forbidden();
    if (rule.type === 'can' && !(actorAreas(actor).includes('admin') && rule.permissions.some((permission) => actor.permissions.has(permission)))) throw forbidden();
    request.actor = actor;
    return true;
  }
}
