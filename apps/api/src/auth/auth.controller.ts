import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { changePasswordSchema, codeSchema, confirmPasswordSchema, forgotSchema, loginSchema, setPasswordSchema, tokenSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CurrentActor, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { SessionService } from './session.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(MfaService) private readonly mfa: MfaService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PersonalDataService) private readonly personal: PersonalDataService,
  ) {}

  @Public() @Post('login') @HttpCode(200) @Accepts(loginSchema)
  login(@Body(new ZodPipe(loginSchema)) body: z.infer<typeof loginSchema>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.auth.login(body, request, response);
  }

  @SignedIn('mfa') @Post('mfa/verify') @HttpCode(204) @Accepts(codeSchema)
  verifyMfa(@CurrentActor() actor: Actor, @Body(new ZodPipe(codeSchema)) body: z.infer<typeof codeSchema>, @Res({ passthrough: true }) response: Response) {
    return this.auth.passMfa(actor, body.code, response);
  }

  @Public() @Post('refresh') @HttpCode(204)
  refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.sessions.refresh(request, response);
  }

  @Public() @Post('logout') @HttpCode(204)
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.sessions.end(request, response);
  }

  @SignedIn('ready', 'mfa', 'mfa_setup') @Get('me')
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor);
  }

  /** Baxışı bitirir və adminin öz hesabına qayıdır. */
  @SignedIn() @Delete('view-as') @HttpCode(204)
  stopView(@CurrentActor() actor: Actor) {
    return this.sessions.stopView(actor.sessionId);
  }

  @Public() @Post('password/forgot') @HttpCode(204) @Accepts(forgotSchema)
  forgot(@Body(new ZodPipe(forgotSchema)) body: z.infer<typeof forgotSchema>, @Req() request: Request) {
    return this.auth.forgot(body.email, request.ip ?? '');
  }

  @Public() @Post('password/link') @HttpCode(200) @Accepts(tokenSchema)
  inspect(@Body(new ZodPipe(tokenSchema)) body: z.infer<typeof tokenSchema>, @Req() request: Request) {
    return this.auth.inspectLink(body.token, request.ip ?? '');
  }

  @Public() @Post('password/set') @HttpCode(204) @Accepts(setPasswordSchema)
  setPassword(@Body(new ZodPipe(setPasswordSchema)) body: z.infer<typeof setPasswordSchema>, @Req() request: Request) {
    return this.auth.setPassword(body.token, body.password, request.ip ?? '');
  }

  @SignedIn() @Post('password/change') @HttpCode(204) @Accepts(changePasswordSchema)
  changePassword(@CurrentActor() actor: Actor, @Body(new ZodPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>) {
    return this.auth.changePassword(actor, body.current, body.password);
  }

  @SignedIn('ready', 'mfa_setup') @Post('mfa/setup') @HttpCode(200)
  setupMfa(@CurrentActor() actor: Actor) {
    return this.mfa.setup(actor);
  }

  @SignedIn('ready', 'mfa_setup') @Post('mfa/enable') @HttpCode(200) @Accepts(codeSchema)
  enableMfa(@CurrentActor() actor: Actor, @Body(new ZodPipe(codeSchema)) body: z.infer<typeof codeSchema>) {
    return this.mfa.enable(actor, body.code);
  }

  @SignedIn() @Post('mfa/disable') @HttpCode(204) @Accepts(confirmPasswordSchema)
  disableMfa(@CurrentActor() actor: Actor, @Body(new ZodPipe(confirmPasswordSchema)) body: z.infer<typeof confirmPasswordSchema>) {
    return this.auth.disableMfa(actor, body.password);
  }

  @SignedIn() @Get('my-data.json')
  myData(@CurrentActor() actor: Actor) {
    return this.personal.own(actor);
  }

  @SignedIn() @Get('sessions')
  listSessions(@CurrentActor() actor: Actor) {
    return this.auth.listSessions(actor);
  }

  @SignedIn() @Delete('sessions/:id') @HttpCode(204)
  revokeSession(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.revokeSession(actor, id);
  }

  @SignedIn() @Post('sessions/revoke-others') @HttpCode(204)
  revokeOthers(@CurrentActor() actor: Actor) {
    return this.auth.revokeOthers(actor);
  }
}
