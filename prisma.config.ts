import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
    shadowDatabaseUrl:
      process.env.SHADOW_DATABASE_URL ??
      'postgresql://creator:creator@localhost:5432/creator_membership_shadow',
  },
});
