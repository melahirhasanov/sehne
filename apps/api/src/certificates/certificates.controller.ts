import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { certificateQuerySchema, type CertificateRules, certificateRulesSchema, issueSchema, revokeSchema } from '@sehne/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor, Public, SignedIn } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { CertificatesService } from './certificates.service.js';

type Lang = z.output<typeof certificateQuerySchema>;
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('certificates')
@Controller()
export class CertificatesController {
  constructor(
    @Inject(CertificatesService) private readonly certificates: CertificatesService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
  ) {}

  @Public() @Get('certificates/:code')
  async view(@Req() request: Request, @Param('code') code: string, @Query(new ZodPipe(certificateQuerySchema)) { lang }: Lang) {
    await this.limits.hit('certificate', request.ip ?? '', 120, 10);
    return this.certificates.view(code, lang);
  }
  @Public() @Get('certificates/:code/file.pdf')
  async file(@Req() request: Request, @Param('code') code: string, @Query(new ZodPipe(certificateQuerySchema)) { lang }: Lang, @Res() response: Response) {
    await this.limits.hit('certificate-file', request.ip ?? '', 60, 10);
    const pdf = await this.certificates.pdf(code, lang);
    response.type('application/pdf').attachment(`${code}.pdf`).send(pdf);
  }
  @SignedIn() @Get('my/certificates')
  mine(@CurrentActor() actor: Actor) {
    return this.certificates.mine(actor);
  }

  @Can('certificate.manage') @Get('admin/events/:id/certificates')
  event(@Id() id: string) {
    return this.certificates.event(id);
  }
  @Can('certificate.manage') @Get('admin/groups/:id/certificates')
  group(@Id() id: string) {
    return this.certificates.group(id);
  }
  @Can('certificate.manage') @Post('admin/groups/:id/certificates') @HttpCode(204) @Accepts(issueSchema)
  issue(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(issueSchema)) { studentIds }: z.output<typeof issueSchema>) {
    return this.certificates.issue(actor, id, studentIds);
  }
  @Can('certificate.manage') @Get('admin/courses/:id/certificate-rules')
  rules(@Id() id: string) {
    return this.certificates.rules(id);
  }
  @Can('certificate.manage') @Put('admin/courses/:id/certificate-rules') @HttpCode(204) @Accepts(certificateRulesSchema)
  setRules(@CurrentActor() actor: Actor, @Id() id: string, @Body(new ZodPipe(certificateRulesSchema)) body: CertificateRules) {
    return this.certificates.setRules(actor, id, body);
  }
  @Can('certificate.manage') @Post('admin/certificates/:code/revoke') @HttpCode(204) @Accepts(revokeSchema)
  revoke(@CurrentActor() actor: Actor, @Param('code') code: string, @Body(new ZodPipe(revokeSchema)) { reason }: z.output<typeof revokeSchema>) {
    return this.certificates.revoke(actor, code, reason);
  }
}
