import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { type Area, areaOf, DEFAULT_PERMISSIONS, type Role, ROLES } from '@sehne/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp } from './harness.js';

type App = Awaited<ReturnType<typeof startApp>>;
type Rule = 'public' | 'signedIn' | 'mfa' | `area:${Area}` | `can:${string}`;

/** Bütün ünvanlar və kimə açıq olduğu. Yeni ünvan bura yazılmasa, test keçmir. */
const ROUTES: Record<string, Rule> = {
  'get /health': 'public',
  'get /certificates/{code}': 'public',
  'get /certificates/{code}/file.pdf': 'public',
  'get /events/{slug}/live': 'public',
  'get /events/{slug}/live/screen': 'public',
  'post /events/{slug}/live/questions': 'public',
  'put /events/{slug}/live/questions/{id}/vote': 'public',
  'put /events/{slug}/live/polls/{id}/vote': 'public',
  'get /meet/{code}': 'public',
  'post /meet/{code}/join': 'public',
  'post /meet/{code}/enter': 'public',
  'post /meet/{code}/hand': 'public',
  'post /meet/{code}/chat': 'public',
  'get /wishes': 'public',
  'post /wishes': 'public',
  'put /wishes/{id}/vote': 'public',
  'delete /wishes/{id}/vote': 'public',
  'get /course-pages': 'public',
  'get /course-pages/{slug}': 'public',
  'post /course-pages/{slug}/applications': 'public',
  'get /site': 'public',
  'get /home': 'public',
  'get /pages/{slug}': 'public',
  'delete /auth/view-as': 'signedIn',
  'get /my/certificates': 'signedIn',
  'get /meetings/{id}': 'signedIn',
  'post /meetings/{id}/open': 'signedIn',
  'post /meetings/{id}/close': 'signedIn',
  'post /meetings/{id}/enter': 'signedIn',
  'post /meetings/{id}/chat': 'signedIn',
  'put /meetings/{id}/mode': 'signedIn',
  'post /meetings/{id}/guests/{guestId}': 'signedIn',
  'get /notices': 'signedIn',
  'get /notices/unread': 'signedIn',
  'post /notices/read': 'signedIn',
  'post /notices/{id}/read': 'signedIn',
  'get /notices/settings': 'signedIn',
  'put /notices/settings': 'signedIn',
  'get /my/invoices': 'signedIn',
  'post /my/invoices/{id}/pay': 'signedIn',
  'get /student/achievements': 'area:student',
  'get /student/topics': 'area:student',
  'get /student/practice': 'area:student',
  'post /student/practice/{id}': 'area:student',
  'put /teacher/bank/{id}/practice': 'area:teacher',
  'get /admin/search': 'area:admin',
  'get /admin/events/{id}/certificates': 'can:certificate.manage',
  'get /admin/groups/{id}/certificates': 'can:certificate.manage',
  'post /admin/groups/{id}/certificates': 'can:certificate.manage',
  'get /admin/courses/{id}/certificate-rules': 'can:certificate.manage',
  'put /admin/courses/{id}/certificate-rules': 'can:certificate.manage',
  'post /admin/certificates/{code}/revoke': 'can:certificate.manage',
  'get /admin/events/{id}/live': 'can:event.live',
  'put /admin/events/{id}/live': 'can:event.live',
  'post /admin/events/{id}/live/polls': 'can:event.live',
  'put /admin/live/questions/{id}': 'can:event.live',
  'put /admin/live/polls/{id}': 'can:event.live',
  'put /admin/live/polls/{id}/status': 'can:event.live',
  'put /admin/live/polls/{id}/screen': 'can:event.live',
  'delete /admin/live/polls/{id}': 'can:event.live',
  'get /admin/meetings': 'can:meeting.run',
  'get /admin/meetings/staff': 'can:meeting.run',
  'post /admin/meetings': 'can:meeting.run',
  'put /admin/meetings/{id}': 'can:meeting.run',
  'delete /admin/meetings/{id}': 'can:meeting.run',
  'get /admin/events/{id}/meeting': 'can:meeting.run',
  'put /admin/events/{id}/meeting': 'can:meeting.run',
  'get /admin/wishes': 'can:request.manage',
  'put /admin/wishes/{id}': 'can:request.manage',
  'get /admin/courses/{id}/page': 'can:course.edit',
  'put /admin/courses/{id}/page': 'can:course.edit',
  'get /admin/applications': 'can:course.edit',
  'put /admin/applications/{id}/status': 'can:course.edit',
  'post /admin/applications/{id}/accept': 'can:course.edit',
  'get /admin/broadcasts': 'can:notice.send',
  'post /admin/broadcasts': 'can:notice.send',
  'get /admin/finance': 'can:finance.read',
  'get /admin/finance.xlsx': 'can:finance.read',
  'get /admin/invoices': 'can:finance.read',
  'get /admin/today': 'can:event.read|finance.read|journal.read|order.read|course.edit|request.manage',
  'get /admin/reports': 'can:finance.read|journal.read|order.read',
  'get /admin/reports.xlsx': 'can:finance.read|journal.read|order.read',
  'post /admin/invoices/{id}/cash': 'can:finance.manage',
  'post /admin/invoices/{id}/cancel': 'can:finance.manage',
  'post /admin/invoices/{id}/refund': 'can:finance.manage',
  'get /admin/groups/{id}/fee': 'can:finance.manage',
  'put /admin/groups/{id}/fee': 'can:finance.manage',
  'get /admin/home': 'can:content.edit',
  'put /admin/home': 'can:content.edit',
  'get /admin/site': 'can:content.edit',
  'put /admin/site': 'can:content.edit',
  'get /admin/pages': 'can:content.edit',
  'get /admin/pages/{id}': 'can:content.edit',
  'post /admin/pages': 'can:content.edit',
  'put /admin/pages/{id}': 'can:content.edit',
  'delete /admin/pages/{id}': 'can:content.edit',
  'get /admin/trash': 'can:event.delete|guest.edit|venue.edit|ticket.edit|content.edit',
  'post /admin/trash/{type}/{id}/restore': 'can:event.delete|guest.edit|venue.edit|ticket.edit|content.edit',
  'get /admin/users/template.xlsx': 'can:user.create',
  'post /admin/users/import': 'can:user.create',
  'post /admin/users/{id}/view-as': 'can:user.view_as',
  'post /auth/login': 'public',
  'post /auth/refresh': 'public',
  'post /auth/logout': 'public',
  'post /auth/password/forgot': 'public',
  'post /auth/password/link': 'public',
  'post /auth/password/set': 'public',
  'post /auth/mfa/verify': 'mfa',
  'get /events/{slug}/tickets': 'public',
  'post /events/{slug}/orders': 'public',
  'post /events/{slug}/promo': 'public',
  'post /events/{slug}/waitlist': 'public',
  'get /orders/{token}': 'public',
  'post /orders/{token}/pay': 'public',
  'post /orders/{token}/cancel': 'public',
  'post /orders/{token}/refunds': 'public',
  'post /orders/{token}/transfer': 'public',
  'get /tickets/{code}': 'public',
  'get /tickets/{code}/pdf': 'public',
  'post /payments/callback': 'public',
  'get /demo-bank/{ref}': 'public',
  'post /demo-bank/{ref}': 'public',
  'get /me/tickets': 'signedIn',
  'get /admin/events/{id}/sales': 'can:ticket.edit',
  'put /admin/events/{id}/sales': 'can:ticket.edit',
  'post /admin/events/{id}/invite': 'can:ticket.edit',
  'delete /admin/waitlist/{id}': 'can:ticket.edit',
  'get /admin/promos': 'can:ticket.edit',
  'post /admin/promos': 'can:ticket.edit',
  'put /admin/promos/{id}': 'can:ticket.edit',
  'delete /admin/promos/{id}': 'can:ticket.edit',
  'get /admin/orders': 'can:order.read',
  'get /admin/orders/{id}': 'can:order.read',
  'post /admin/orders/{id}/approve': 'can:order.manage',
  'post /admin/orders/{id}/reject': 'can:order.manage',
  'post /admin/orders/{id}/resend': 'can:order.manage',
  'post /admin/orders/{id}/refunds': 'can:payment.refund',
  'post /admin/refunds/{id}/accept': 'can:payment.refund',
  'post /admin/refunds/{id}/reject': 'can:payment.refund',
  'get /admin/checkin': 'can:ticket.checkin',
  'get /admin/checkin/{id}': 'can:ticket.checkin',
  'get /admin/checkin/{id}/search': 'can:ticket.checkin',
  'post /admin/checkin/{id}/scan': 'can:ticket.checkin',
  'post /admin/checkin/{id}/tickets/{ticketId}': 'can:ticket.checkin',
  'delete /admin/checkin/{id}/tickets/{ticketId}': 'can:ticket.checkin',
  'get /auth/me': 'signedIn',
  'post /auth/password/change': 'signedIn',
  'post /auth/mfa/setup': 'signedIn',
  'post /auth/mfa/enable': 'signedIn',
  'post /auth/mfa/disable': 'signedIn',
  'get /auth/sessions': 'signedIn',
  'delete /auth/sessions/{id}': 'signedIn',
  'post /auth/sessions/revoke-others': 'signedIn',
  'get /teacher': 'area:teacher',
  'get /student': 'area:student',
  'get /parent/children': 'area:parent',
  'get /parent/children/{id}': 'area:parent',
  'get /admin/overview': 'can:user.read',
  'get /admin/users': 'can:user.read',
  'get /admin/users/{id}': 'can:user.read',
  'post /admin/users': 'can:user.create',
  'patch /admin/users/{id}': 'can:user.update',
  'put /admin/users/{id}/children': 'can:user.update',
  'put /admin/users/{id}/roles': 'can:user.roles',
  'post /admin/users/{id}/block': 'can:user.block',
  'post /admin/users/{id}/unblock': 'can:user.block',
  'post /admin/users/{id}/link': 'can:user.sessions',
  'post /admin/users/{id}/sessions/revoke': 'can:user.sessions',
  'post /admin/users/{id}/mfa/reset': 'can:user.sessions',
  'get /auth/my-data.json': 'signedIn',
  'get /admin/users/{id}/data.json': 'can:role.manage',
  'post /admin/users/{id}/erase': 'can:role.manage',
  'get /admin/roles': 'can:role.manage',
  'put /admin/roles/{key}': 'can:role.manage',
  'get /admin/audit': 'can:audit.read',
  'get /events': 'public',
  'get /events/{slug}': 'public',
  'get /events/{slug}/calendar.ics': 'public',
  'get /event-types': 'public',
  'get /guests': 'public',
  'get /guests/{slug}': 'public',
  'get /sitemap': 'public',
  'get /media/{id}/{width}': 'public',
  'post /admin/media': 'can:event.edit|guest.edit',
  'put /admin/media/{id}': 'can:event.edit|guest.edit',
  'get /admin/events': 'can:event.read',
  'get /admin/event-options': 'can:event.read',
  'get /admin/events/{id}': 'can:event.read',
  'post /admin/events': 'can:event.edit',
  'post /admin/events/{id}/copy': 'can:event.edit',
  'put /admin/events/{id}': 'can:event.edit',
  'post /admin/events/{id}/publish': 'can:event.publish',
  'post /admin/events/{id}/unpublish': 'can:event.publish',
  'post /admin/events/{id}/cancel': 'can:event.publish',
  'delete /admin/events/{id}': 'can:event.delete',
  'post /admin/events/{id}/restore': 'can:event.delete',
  'get /admin/guests': 'can:guest.edit',
  'get /admin/guests/{id}': 'can:guest.edit',
  'post /admin/guests': 'can:guest.edit',
  'put /admin/guests/{id}': 'can:guest.edit',
  'delete /admin/guests/{id}': 'can:guest.edit',
  'get /admin/guests/{id}/private': 'can:guest.private',
  'put /admin/guests/{id}/private': 'can:guest.private',
  'get /admin/venues': 'can:venue.edit',
  'get /admin/venues/{id}': 'can:venue.edit',
  'post /admin/venues': 'can:venue.edit',
  'put /admin/venues/{id}': 'can:venue.edit',
  'delete /admin/venues/{id}': 'can:venue.edit',
  'get /admin/event-types': 'can:venue.edit',
  'post /admin/event-types': 'can:venue.edit',
  'put /admin/event-types/{id}': 'can:venue.edit',
  'delete /admin/event-types/{id}': 'can:venue.edit',
  'get /archive': 'public',
  'get /archive/files/{id}': 'public',
  'get /archive/{slug}': 'public',
  'get /event-requests/types': 'public',
  'post /event-requests': 'public',
  'get /events/{slug}/signing': 'public',
  'get /tickets/{code}/signing': 'public',
  'put /tickets/{code}/dedication': 'public',
  'put /orders/{token}/slot': 'public',
  'get /admin/events/{id}/archive': 'can:event.edit',
  'put /admin/events/{id}/archive': 'can:event.edit',
  'post /admin/events/{id}/archive/files': 'can:event.edit',
  'get /admin/archive-files/{id}': 'can:event.edit',
  'get /admin/events/{id}/signing': 'can:ticket.edit',
  'put /admin/events/{id}/signing': 'can:ticket.edit',
  'delete /admin/events/{id}/signing': 'can:ticket.edit',
  'get /admin/signing': 'can:signing.run',
  'get /admin/signing/{id}': 'can:signing.run',
  'post /admin/signing/{id}/next': 'can:signing.run',
  'post /admin/signing/{id}/pause': 'can:signing.run',
  'post /admin/signing/{id}/tickets/{ticketId}/back': 'can:signing.run',
  'post /admin/signing/{id}/tickets/{ticketId}/book': 'can:signing.run',
  'get /admin/requests': 'can:request.manage',
  'get /admin/requests/{id}': 'can:request.manage',
  'put /admin/requests/{id}/status': 'can:request.manage',
  'post /admin/requests/{id}/notes': 'can:request.manage',
  'delete /admin/requests/{id}': 'can:request.manage',
  'post /join': 'public',
  'get /course-files/open/{token}': 'public',
  'get /groups/{id}': 'signedIn',
  'get /groups/{id}/feed': 'signedIn',
  'get /groups/{id}/lessons': 'signedIn',
  'get /groups/{id}/materials': 'signedIn',
  'post /posts/{id}/comments': 'signedIn',
  'delete /comments/{id}': 'signedIn',
  'post /course-files': 'signedIn',
  'get /course-files/{id}/link': 'signedIn',
  'post /teacher/groups/{id}/posts': 'area:teacher',
  'put /teacher/posts/{id}': 'area:teacher',
  'delete /teacher/posts/{id}': 'area:teacher',
  'get /teacher/groups/{id}/students': 'area:teacher',
  'delete /teacher/groups/{id}/students/{studentId}': 'area:teacher',
  'get /teacher/groups/{id}/students/{studentId}/grades': 'area:teacher',
  'post /teacher/groups/{id}/code': 'area:teacher',
  'delete /teacher/groups/{id}/code': 'area:teacher',
  'get /teacher/groups/{id}/policy': 'area:teacher',
  'put /teacher/groups/{id}/policy': 'area:teacher',
  'get /teacher/groups/{id}/journal': 'area:teacher',
  'get /teacher/groups/{id}/journal.xlsx': 'area:teacher',
  'get /teacher/groups/{id}/journal.pdf': 'area:teacher',
  'post /teacher/groups/{id}/lessons': 'area:teacher',
  'get /teacher/lessons/{id}': 'area:teacher',
  'put /teacher/lessons/{id}': 'area:teacher',
  'put /teacher/lessons/{id}/attendance': 'area:teacher',
  'post /teacher/groups/{id}/materials': 'area:teacher',
  'put /teacher/materials/{id}': 'area:teacher',
  'delete /teacher/materials/{id}': 'area:teacher',
  'get /teacher/groups/{id}/assignments': 'area:teacher',
  'post /teacher/groups/{id}/assignments': 'area:teacher',
  'get /teacher/assignments/{id}': 'area:teacher',
  'put /teacher/assignments/{id}': 'area:teacher',
  'delete /teacher/assignments/{id}': 'area:teacher',
  'put /teacher/assignments/{id}/scores': 'area:teacher',
  'get /teacher/assignments/{id}/students/{studentId}': 'area:teacher',
  'put /teacher/assignments/{id}/students/{studentId}': 'area:teacher',
  'post /teacher/assignments/{id}/students/{studentId}/return': 'area:teacher',
  'put /teacher/course-files/{id}/notes': 'area:teacher',
  'get /teacher/bank': 'area:teacher',
  'post /teacher/bank': 'area:teacher',
  'get /teacher/bank/template.xlsx': 'area:teacher',
  'post /teacher/bank/import': 'area:teacher',
  'get /teacher/bank/{id}': 'area:teacher',
  'put /teacher/bank/{id}': 'area:teacher',
  'delete /teacher/bank/{id}': 'area:teacher',
  'post /teacher/groups/{id}/quizzes': 'area:teacher',
  'get /teacher/quizzes/{id}': 'area:teacher',
  'put /teacher/quizzes/{id}': 'area:teacher',
  'put /teacher/quizzes/{id}/review': 'area:teacher',
  'get /teacher/quizzes/{id}/analysis': 'area:teacher',
  'put /teacher/quizzes/{id}/students/{studentId}': 'area:teacher',
  'get /teacher/quizzes/{id}/live': 'area:teacher',
  'post /teacher/quizzes/{id}/live': 'area:teacher',
  'get /teacher/attempts/{id}': 'area:teacher',
  'put /teacher/attempts/{id}/grades': 'area:teacher',
  'post /student/join': 'area:student',
  'post /lessons/webhook': 'public',
  'get /recordings/open/{token}': 'signedIn',
  'put /parent/children/{id}/consent': 'area:parent',
  'get /lessons/{id}/room': 'signedIn',
  'post /lessons/{id}/room/enter': 'signedIn',
  'post /lessons/{id}/room/hand': 'signedIn',
  'get /lessons/{id}/room/chat': 'signedIn',
  'post /lessons/{id}/room/chat': 'signedIn',
  'get /lessons/{id}/room/board': 'signedIn',
  'post /lessons/{id}/room/board': 'signedIn',
  'post /polls/{id}/vote': 'signedIn',
  'get /recordings/{id}/link': 'signedIn',
  'post /teacher/lessons/{id}/room/open': 'area:teacher',
  'post /teacher/lessons/{id}/room/close': 'area:teacher',
  'put /teacher/lessons/{id}/room/settings': 'area:teacher',
  'post /teacher/lessons/{id}/room/admit': 'area:teacher',
  'post /teacher/lessons/{id}/room/remove': 'area:teacher',
  'post /teacher/lessons/{id}/room/mute': 'area:teacher',
  'post /teacher/lessons/{id}/room/lower': 'area:teacher',
  'put /teacher/lessons/{id}/room/breakouts': 'area:teacher',
  'put /teacher/lessons/{id}/room/quiz': 'area:teacher',
  'post /teacher/lessons/{id}/room/polls': 'area:teacher',
  'post /teacher/polls/{id}/end': 'area:teacher',
  'post /teacher/lessons/{id}/recordings': 'area:teacher',
  'post /teacher/recordings/{id}/chunks/{index}': 'area:teacher',
  'post /teacher/recordings/{id}/stop': 'area:teacher',
  'delete /teacher/recordings/{id}': 'area:teacher',
  'post /teacher/lessons/{id}/qr': 'area:teacher',
  'post /teacher/lessons/{id}/reasons/{studentId}': 'area:teacher',
  'get /student/lessons/{id}': 'area:student',
  'post /student/lessons/{id}/reason': 'area:student',
  'post /student/attendance/scan': 'area:student',
  'get /student/quizzes/{id}': 'area:student',
  'post /student/quizzes/{id}/attempts': 'area:student',
  'get /student/quizzes/{id}/live': 'area:student',
  'get /student/attempts/{id}': 'area:student',
  'put /student/attempts/{id}/answers': 'area:student',
  'post /student/attempts/{id}/submit': 'area:student',
  'post /student/attempts/{id}/events': 'area:student',
  'get /student/groups/{id}/assignments': 'area:student',
  'get /student/groups/{id}/grades': 'area:student',
  'get /student/assignments/{id}': 'area:student',
  'put /student/assignments/{id}/submission': 'area:student',
  'get /parent/children/{id}/groups/{groupId}': 'area:parent',
  'get /admin/courses': 'can:course.edit',
  'post /admin/courses': 'can:course.edit',
  'get /admin/courses/{id}': 'can:course.edit',
  'put /admin/courses/{id}': 'can:course.edit',
  'post /admin/courses/{id}/groups': 'can:course.edit',
  'get /admin/course-people': 'can:course.edit',
  'get /admin/groups/{id}': 'can:course.edit',
  'put /admin/groups/{id}': 'can:course.edit',
  'post /admin/groups/{id}/students': 'can:course.edit',
  'delete /admin/groups/{id}/students/{studentId}': 'can:course.edit',
  'get /admin/groups/{id}/journal': 'can:journal.read',
  'get /admin/groups/{id}/students/{studentId}/grades': 'can:journal.read',
};

const allowed = (role: Role, rule: Rule): boolean => {
  if (rule === 'public' || rule === 'signedIn') return true;
  if (rule === 'mfa') return false;
  const [type, value] = rule.split(':') as ['area' | 'can', string];
  if (type === 'area') return areaOf(role) === value;
  return role === 'SUPER_ADMIN' || value.split('|').some((key) => (DEFAULT_PERMISSIONS[role] as readonly string[]).includes(key));
};

const NOBODY = '00000000-0000-7000-8000-000000000000';
const parse = (route: string) => {
  const [method, path] = route.split(' ') as ['get', string];
  return { method, path: path.replace(/\{(id|ticketId|studentId|groupId|guestId)\}/g, NOBODY).replace('{key}', 'YOXDUR') };
};

let api: App;
beforeAll(async () => {
  api = await startApp();
});
afterAll(() => api.app.close());

describe('icazələr', () => {
  it('siyahı real API ilə eynidir', () => {
    const document = SwaggerModule.createDocument(api.app, new DocumentBuilder().build());
    const real = Object.entries(document.paths).flatMap(([path, methods]) => Object.keys(methods).map((method) => `${method} ${path.replace('/api/v1', '')}`));
    expect(real.sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it('girişsiz sorğu 401 alır', async () => {
    for (const [route, rule] of Object.entries(ROUTES)) {
      if (rule === 'public') continue;
      const { method, path } = parse(route);
      const response = await api.client().send(method, path);
      expect(response.status, route).toBe(401);
    }
  });

  it.each(ROLES)('%s yalnız öz bölməsinə girir', async (role) => {
    const { send } = await api.signIn(role);
    for (const [route, rule] of Object.entries(ROUTES)) {
      if (rule === 'public') continue;
      const { method, path } = parse(route);
      const response = await send(method, path);
      if (allowed(role, rule)) expect([200, 201, 204, 400, 404], `${role} ${route}`).toContain(response.status);
      else expect(response.status, `${role} ${route}`).toBe(403);
    }
  });

  it('iki rolu olan şəxs hər iki bölməyə girir, üçüncüyə yox', async () => {
    const { get } = await api.signIn('TEACHER', 'PARENT');
    await get('/teacher').expect(200);
    await get('/parent/children').expect(200);
    await get('/student').expect(403);
    await get('/admin/users').expect(403);
  });

  it('super admin rolun icazəsini dəyişəndə dərhal işləyir və jurnala düşür', async () => {
    const boss = await api.signIn('SUPER_ADMIN');
    const accountant = await api.signIn('ACCOUNTANT');
    await accountant.get('/admin/audit').expect(403);
    await boss.put('/admin/roles/ACCOUNTANT', { permissions: ['audit.read'] }).expect(204);
    await accountant.get('/admin/audit').expect(200);
    await boss.put('/admin/roles/ACCOUNTANT', { permissions: [] }).expect(204);
    await accountant.get('/admin/audit').expect(403);
    await boss.put('/admin/roles/STUDENT', { permissions: ['user.read'] }).expect(409);
    await boss.put('/admin/roles/SUPER_ADMIN', { permissions: [] }).expect(409);
    const log = await boss.get('/admin/audit?action=role.permissions_changed').expect(200);
    expect(log.body.items[0]).toMatchObject({ target: 'ACCOUNTANT', before: ['audit.read'], after: [] });
  });

  it('valideyn yalnız öz övladını görür', async () => {
    const parent = await api.signIn('PARENT');
    const [own, other] = await Promise.all([api.createUser('STUDENT'), api.createUser('STUDENT')]);
    await api.prisma.parentStudent.create({ data: { parentId: parent.user.id, studentId: own.id } });
    expect((await parent.get('/parent/children').expect(200)).body).toEqual([{ id: own.id, name: own.name }]);
    await parent.get(`/parent/children/${own.id}`).expect(200);
    await parent.get(`/parent/children/${other.id}`).expect(404);
  });
});
