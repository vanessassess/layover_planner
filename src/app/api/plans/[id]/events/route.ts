import type { NextRequest } from 'next/server';
import { db, dbConfigured, schema } from '@/lib/db';
import { EventRequest } from '@/lib/plan/inputs';
import { rateLimit } from '@/lib/rateLimit';

/** POST /api/plans/GA-XXXXXX/events: live-mode signals (skip, extend, missed ride, booking click ...). */
export async function POST(req: NextRequest, ctx: RouteContext<'/api/plans/[id]/events'>) {
  const limited = rateLimit(req, 'events', 120);
  if (limited) return limited;
  const { id } = await ctx.params;
  const parsed = EventRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid event' }, { status: 400 });
  if (!dbConfigured()) return new Response(null, { status: 202 }); // accepted, not stored
  try {
    await db().insert(schema.planEvents).values({ planId: id, ...parsed.data });
    return new Response(null, { status: 201 });
  } catch (e) {
    console.error('plan event', e); // unknown plan id violates the foreign key
    return Response.json({ error: 'could not store event' }, { status: 400 });
  }
}
