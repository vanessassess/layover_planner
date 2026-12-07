import 'server-only';
import { neon } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema';

let _db: NeonHttpDatabase<typeof schema> | null = null;

export const dbConfigured = () => !!process.env.DATABASE_URL;

/** Lazily connected so the app builds and runs without a database (API routes then answer 503). */
export function db() {
  if (!_db) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    _db = drizzle(neon(process.env.DATABASE_URL), { schema });
  }
  return _db;
}

export { schema };
