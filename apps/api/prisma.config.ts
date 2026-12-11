import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Compose keeps DATABASE_URL in the repository root .env. A package-local
// .env overrides it. Variables already set in the environment win.
const packageRoot = process.cwd();
dotenv.config({ path: resolve(packageRoot, '../../.env') });
dotenv.config({ path: resolve(packageRoot, '.env') });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // prisma generate does not connect. An empty string lets that command run
    // when DATABASE_URL is unset. migrate deploy still fails clearly without it.
    url: process.env.DATABASE_URL ?? '',
  },
});
