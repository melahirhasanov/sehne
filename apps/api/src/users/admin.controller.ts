import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { auditQuerySchema, createUserSchema, eraseUserSchema, setChildrenSchema, setPermissionsSchema, setRolesSchema, updateUserSchema, usersQuerySchema } from '@sehne/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { Can, CurrentActor } from '../access/access.decorators.js';
import type { Actor } from '../access/actor.js';
import { RolesService } from '../access/roles.service.js';
import { SessionService } from '../auth/session.service.js';
import { AuditService } from '../audit/audit.service.js';
import { fail } from '../common/fail.js';
import { userTemplate } from './user-import.js';
import { Accepts, ZodPipe } from '../common/zod.pipe.js';
import { PersonalDataService } from './personal-data.service.js';
import { UsersService } from './users.service.js';

@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(RolesService) private readonly roles: RolesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(PersonalDataService) private readonly personal: PersonalDataService,
  ) {}

  @Can('user.read') @Get('overview')
  overview(@CurrentActor() actor: Actor) {
    return this.users.overview(actor);
  }

  @Can('user.read') @Get('users')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(usersQuerySchema)) query: z.infer<typeof usersQuerySchema>) {
    return this.users.list(actor, query);
  }

  @Can('user.create') @Get('users/template.xlsx')
  async template(@Res() response: Response) {
    response.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('istifadeciler-numune.xlsx').send(await userTemplate());
  }
  @Can('user.create') @Post('users/import') @HttpCode(200) @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  import(@CurrentActor() actor: Actor, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file?.buffer.length) throw fail(400, 'NO_FILE', 'Faylı seç');
    return this.users.import(actor, file.buffer);
  }

  @Can('user.read') @Get('users/:id')
  detail(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.detail(actor, id);
  }

  @Can('user.create') @Post('users') @Accepts(createUserSchema)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(createUserSchema)) body: z.infer<typeof createUserSchema>) {
    return this.users.create(actor, body);
  }

  @Can('role.manage') @Get('users/:id/data.json')
  data(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.personal.ofUser(actor, id);
  }
  @Can('role.manage') @Post('users/:id/erase') @HttpCode(204) @Accepts(eraseUserSchema)
  erase(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(eraseUserSchema)) body: z.infer<typeof eraseUserSchema>) {
    return this.personal.erase(actor, id, body.email);
  }

  @Can('user.view_as') @Post('users/:id/view-as') @HttpCode(204)
  viewAs(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.viewAs(actor, id);
  }

  @Can('user.update') @Patch('users/:id') @HttpCode(204) @Accepts(updateUserSchema)
  rename(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateUserSchema)) body: z.infer<typeof updateUserSchema>) {
    return this.users.rename(actor, id, body.name);
  }

  @Can('user.update') @Put('users/:id/children') @HttpCode(204) @Accepts(setChildrenSchema)
  setChildren(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(setChildrenSchema)) body: z.infer<typeof setChildrenSchema>) {
    return this.users.setChildren(actor, id, body.studentIds);
  }

  @Can('user.roles') @Put('users/:id/roles') @HttpCode(204) @Accepts(setRolesSchema)
  setRoles(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(setRolesSchema)) body: z.infer<typeof setRolesSchema>) {
    return this.users.setRoles(actor, id, body.roles);
  }

  @Can('user.block') @Post('users/:id/block') @HttpCode(204)
  block(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.block(actor, id);
  }

  @Can('user.block') @Post('users/:id/unblock') @HttpCode(204)
  unblock(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.unblock(actor, id);
  }

  @Can('user.sessions') @Post('users/:id/link') @HttpCode(204)
  sendLink(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.sendLink(actor, id);
  }

  @Can('user.sessions') @Post('users/:id/sessions/revoke') @HttpCode(204)
  revokeSessions(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.revokeSessions(actor, id);
  }

  @Can('user.sessions') @Post('users/:id/mfa/reset') @HttpCode(204)
  resetMfa(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.resetMfa(actor, id);
  }

  @Can('role.manage') @Get('roles')
  listRoles() {
    return this.roles.list();
  }

  @Can('role.manage') @Put('roles/:key') @HttpCode(204) @Accepts(setPermissionsSchema)
  setPermissions(@CurrentActor() actor: Actor, @Param('key') key: string, @Body(new ZodPipe(setPermissionsSchema)) body: z.infer<typeof setPermissionsSchema>) {
    return this.roles.setPermissions(actor, key, body.permissions);
  }

  @Can('audit.read') @Get('audit')
  auditLog(@Query(new ZodPipe(auditQuerySchema)) query: z.infer<typeof auditQuerySchema>) {
    return this.audit.list(query);
  }
}
