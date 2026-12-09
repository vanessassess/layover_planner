/* Reads the rows the insights page and the CSV export work on. Server only. */
import { desc, sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import type { Rows } from './insights';

const LIMIT = 20_000;

export async function load(): Promise<Rows> {
  const [plans, events, feedback, items] = await Promise.all([
    db().select({ id: schema.plans.id, createdAt: schema.plans.createdAt, mode: schema.plans.mode, verdict: schema.plans.verdict,
      itemIds: schema.plans.itemIds, inputs: schema.plans.inputs, rankerVersion: schema.plans.rankerVersion })
      .from(schema.plans).orderBy(desc(schema.plans.createdAt)).limit(LIMIT),
    db().select({ planId: schema.planEvents.planId, createdAt: schema.planEvents.createdAt, type: schema.planEvents.type,
      itemId: schema.planEvents.itemId, payload: schema.planEvents.payload })
      .from(schema.planEvents).orderBy(desc(schema.planEvents.createdAt)).limit(LIMIT),
    db().select().from(schema.feedback).orderBy(desc(schema.feedback.createdAt)).limit(LIMIT),
    // inactive items too: old plans still point at them
    db().select({ id: schema.catalogItems.id, name: sql<string>`${schema.catalogItems.data}->>'name'` }).from(schema.catalogItems),
  ]);
  return { plans, events, feedback, names: Object.fromEntries(items.map((i) => [i.id, i.name ?? i.id])) };
}
