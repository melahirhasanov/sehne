// Yalnız inkişaf və test üçün: hər rol üçün bir hesab. Şifrə .env faylındakı SEED_PASSWORD-dur.
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import type { Role } from '@sehne/shared';
import { ensureRoles } from '../src/access/roles.service.js';
import { hashPassword } from '../src/auth/password.js';
import { loadEnv } from '../src/config/env.js';
import { FileStore } from '../src/media/file-store.js';
import { MediaService } from '../src/media/media.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { seedCourses } from './seed-courses.js';
import { seedQuizzes } from './seed-quizzes.js';
import { seedEvents, seedSales } from './seed-events.js';
import { seedArchive, seedRequests, seedSigning } from './seed-extras.js';

const PEOPLE: [email: string, name: string, role: Role][] = [
  ['super@sehne.test', 'Leyla Super', 'SUPER_ADMIN'],
  ['admin@sehne.test', 'Kamran Admin', 'ADMIN'],
  ['tedbir@sehne.test', 'Nərmin Tədbir', 'EVENT_MANAGER'],
  ['giris@sehne.test', 'Orxan Giriş', 'CHECKIN_STAFF'],
  ['kurs@sehne.test', 'Günel Kurs', 'COURSE_MANAGER'],
  ['maliyye@sehne.test', 'Tural Maliyyə', 'ACCOUNTANT'],
  ['mezmun@sehne.test', 'Səbinə Məzmun', 'CONTENT_EDITOR'],
  ['muellim@sehne.test', 'Rəşad Müəllim', 'TEACHER'],
  ['sagird@sehne.test', 'Aysel Şagird', 'STUDENT'],
  ['sagird2@sehne.test', 'Əli Şagird', 'STUDENT'],
  ['valideyn@sehne.test', 'Sevda Valideyn', 'PARENT'],
];

const password = process.env.SEED_PASSWORD;
if (process.env.NODE_ENV === 'production' && process.env.DEMO_SITE !== 'true') throw new Error('Nümunə hesablar serverdə yaradılmır.');
if (!password || password.length < 10) throw new Error('SEED_PASSWORD .env faylında ən azı 10 simvol olmalıdır.');

const prisma = new PrismaService();
try {
  await ensureRoles(prisma);
  if ((await prisma.user.count()) > 0) {
    console.log('Bazada hesablar var, nümunə hesablar əlavə olunmadı.');
  } else {
    const passwordHash = await hashPassword(password);
    const now = new Date();
    const ids = new Map<string, string>();
    for (const [email, name, roleKey] of PEOPLE) {
      const user = await prisma.user.create({ data: { email, name, passwordHash, emailVerifiedAt: now, roles: { create: { roleKey } } } });
      ids.set(email, user.id);
    }
    await prisma.parentStudent.create({ data: { parentId: ids.get('valideyn@sehne.test')!, studentId: ids.get('sagird@sehne.test')! } });
    console.log(`${PEOPLE.length} nümunə hesab yaradıldı. Şifrə: .env faylında SEED_PASSWORD.`);
  }
  if ((await prisma.event.count()) + (await prisma.venue.count()) + (await prisma.speaker.count()) === 0) {
    const poster = await readFile(fileURLToPath(new URL('../../web/assets/posters/hall.webp', import.meta.url)));
    console.log(`${await seedEvents(prisma, new MediaService(prisma, new FileStore(loadEnv())), poster)} nümunə tədbir yaradıldı.`);
  }
  const sales = await seedSales(prisma);
  if (sales) console.log(`${sales} nümunə tədbirə bilet satışı əlavə olundu. Promo kod: SEHNE20.`);
  if (await seedSigning(prisma)) console.log('İmza gününə vaxt aralıqları əlavə olundu.');
  if (await seedArchive(prisma, new MediaService(prisma, new FileStore(loadEnv())))) console.log('Keçmiş tədbirə nümunə arxiv əlavə olundu.');
  const requests = await seedRequests(prisma);
  if (requests) console.log(`${requests} nümunə tədbir müraciəti əlavə olundu.`);
  if (await seedCourses(prisma)) console.log('Nümunə kurs əlavə olundu: müəllim, 2 şagird, dərslər və qiymətlər.');
  if (await seedQuizzes(prisma)) console.log('Nümunə quizlər əlavə olundu: sual bankı, sərbəst quiz, imtahan və canlı quiz.');
} finally {
  await prisma.$disconnect();
}
