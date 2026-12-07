import type { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, dbConfigured, schema } from '@/lib/db';

/** GET /api/plans/GA-XXXXXX: reopen a saved plan (shareable link, live mode after a reload). */
export async function GET(_req: NextRequest, ctx: RouteContext<'/api/plans/[id]'>) {
  const { id } = await ctx.params;
  if (!dbConfigured()) return Response.json({ error: 'database not configured' }, { status: 503 });
  const [row] = await db().select().from(schema.plans).where(eq(schema.plans.id, id)).limit(1);
  if (!row) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(row);
}
