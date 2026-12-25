import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` baza olmadan da işləməlidir, ona görə boş sətir icazəlidir.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
