import type { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, dbConfigured, schema } from '@/lib/db';
import { amsterdamTime, dayLabel, GRACE_MIN, hhmm, makeToken, passCode, passEnabled, passVenue, qrSvg } from '@/lib/pass';
import { rateLimit } from '@/lib/rateLimit';

/** GET /api/plans/GA-XXXXXX/pass?item=<venue id>: the traveller's GateAway pass for one venue, valid until boarding. */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/plans/[id]/pass'>) {
  const limited = rateLimit(req, 'pass', 30);
  if (limited) return limited;
  const { id } = await ctx.params;
  const venue = passVenue(req.nextUrl.searchParams.get('item') ?? '');
  if (!venue) return Response.json({ error: 'no GateAway deal at this venue' }, { status: 404 });
  if (!passEnabled() || !dbConfigured()) return Response.json({ error: 'the pass is not available right now' }, { status: 503 });

  const [plan] = await db().select({ travelDate: schema.plans.travelDate, inputs: schema.plans.inputs, mode: schema.plans.mode })
    .from(schema.plans).where(eq(schema.plans.id, id)).limit(1);
  const boarding = (plan?.inputs as { boarding?: unknown } | undefined)?.boarding;
  if (!plan?.travelDate || typeof boarding !== 'number') return Response.json({ error: 'plan not found' }, { status: 404 });

  const board = amsterdamTime(plan.travelDate, boarding);
  const token = makeToken(id, venue.id, new Date(board.getTime() + GRACE_MIN * 60_000))!;
  const url = `${req.nextUrl.origin}/p/${token}`;
  return Response.json(
    { url, code: passCode(id, venue.id), svg: qrSvg(url), venue: venue.name, pct: venue.pct, boarding: hhmm(board), day: dayLabel(board), expired: board.getTime() + GRACE_MIN * 60_000 < Date.now() },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
