// İlk super admin: node dist/cli/create-admin.js "Ad Soyad" ad@mail.com
// Şifrəni burada yazmırıq, dəvət linki poçta gedir.
import { createUserSchema } from '@sehne/shared';
import { ensureRoles } from '../access/roles.service.js';
import { AuditService } from '../audit/audit.service.js';
import { LinkService } from '../auth/link.service.js';
import { loadEnv } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const input = createUserSchema.parse({ name: process.argv[2], email: process.argv[3], roles: ['SUPER_ADMIN'] });
const prisma = new PrismaService();
try {
  await ensureRoles(prisma);
  const links = new LinkService(prisma);
  const { user, token } = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name: input.name, email: input.email, roles: { create: { roleKey: 'SUPER_ADMIN' } } } });
    await new AuditService(prisma).write({ action: 'user.created', actorId: null, ip: 'cli', target: { type: 'user', id: user.id }, after: input }, tx);
    return { user, token: await links.create(user.id, 'INVITE', tx) };
  });
  await new MailService(loadEnv()).sendLink('INVITE', user, token);
  console.log('Super admin yaradıldı, dəvət linki göndərildi.');
} finally {
  await prisma.$disconnect();
}
