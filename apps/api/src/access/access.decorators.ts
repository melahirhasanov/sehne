import { applyDecorators, createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Area, SessionState } from '@sehne/shared';
import type { Request } from 'express';
import type { Actor, Grant } from './actor.js';

export type AccessRule =
  | { type: 'public' }
  /** Girmiş istənilən istifadəçi. states: hansı giriş vəziyyətlərində açıqdır. */
  | { type: 'signedIn'; states: SessionState[] }
  | { type: 'area'; area: Area }
  | { type: 'can'; permissions: Grant[] };

export const ACCESS_RULE = 'access-rule';
const rule = (value: AccessRule) => SetMetadata(ACCESS_RULE, value);
const secured = (value: AccessRule) => applyDecorators(rule(value), ApiCookieAuth(), ApiUnauthorizedResponse(), ApiForbiddenResponse());

export const Public = () => rule({ type: 'public' });
export const SignedIn = (...states: SessionState[]) => secured({ type: 'signedIn', states: states.length ? states : ['ready'] });
export const InArea = (area: Area) => secured({ type: 'area', area });
/** Admin bölməsi + icazə açarı. Bir neçəsi yazılsa, biri kifayətdir. */
export const Can = (...permissions: Grant[]) => secured({ type: 'can', permissions });

export type ActorRequest = Request & { actor?: Actor };
export const CurrentActor = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<ActorRequest>().actor!);
