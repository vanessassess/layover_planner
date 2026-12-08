import { config } from 'dotenv';
// ENV_FILE=.env.production.local npm run db:migrate  targets another database (e.g. Neon's main branch)
config({ path: process.env.ENV_FILE ?? '.env.local' });
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL! },
});
