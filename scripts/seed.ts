/* Loads the catalog (and embeddings, if computed) into the database. Safe to re-run: upserts by id, and switches
   off items that are no longer in the catalog (their plans and stats keep pointing at them).
   npm run db:seed */
import { config } from 'dotenv';
// ENV_FILE=.env.production.local npm run db:migrate  targets another database (e.g. Neon's main branch)
config({ path: process.env.ENV_FILE ?? '.env.local' });
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { ACTIVITIES, FOOD, SPACES } from '../src/data/catalog';
import emb from '../src/data/embeddings.json';
import { catalogItems } from '../src/lib/db/schema';

async function main() {
  const db = drizzle(neon(process.env.DATABASE_URL!));
  const e = emb as { model: string; items: Record<string, number[]> };
  const rows = [
    ...ACTIVITIES.map((a) => ({ id: a.id, kind: 'activity' as const, data: a, embedding: e.items[a.id] ?? null, embeddingModel: e.items[a.id] ? e.model : null })),
    ...SPACES.map((s) => ({ id: s.id, kind: 'space' as const, data: s, embedding: null, embeddingModel: null })),
    ...FOOD.map((f) => ({ id: f.id, kind: 'food' as const, data: f, embedding: null, embeddingModel: null })),
  ];
  for (const r of rows) {
    await db.insert(catalogItems).values(r).onConflictDoUpdate({
      target: catalogItems.id,
      set: { kind: r.kind, data: r.data, embedding: r.embedding, embeddingModel: r.embeddingModel, active: true, updatedAt: sql`now()` },
    });
  }
  const off = await db.update(catalogItems).set({ active: false, updatedAt: sql`now()` })
    .where(and(eq(catalogItems.hub, 'AMS'), eq(catalogItems.active, true), notInArray(catalogItems.id, rows.map((r) => r.id))))
    .returning({ id: catalogItems.id });
  console.log(`seeded ${rows.length} catalog items${off.length ? `, switched off ${off.length}: ${off.map((o) => o.id).join(', ')}` : ''}`);
}
main();
