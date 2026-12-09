/* Reads pass uses from the database. Server only. */
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';

/** when this plan's pass was used at this venue, or null */
export async function redeemedAt(planId: string, itemId: string): Promise<Date | null> {
  const [row] = await db().select({ at: schema.planEvents.createdAt }).from(schema.planEvents)
    .where(and(eq(schema.planEvents.planId, planId), eq(schema.planEvents.itemId, itemId), eq(schema.planEvents.type, 'pass_redeemed'))).limit(1);
  return row?.at ?? null;
}
