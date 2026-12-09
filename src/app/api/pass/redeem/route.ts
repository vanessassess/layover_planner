import type { NextRequest } from 'next/server';
import { db, dbConfigured, schema } from '@/lib/db';
import { checkToken, hhmm, passVenue } from '@/lib/pass';
import { redeemedAt } from '@/lib/passStore';
import { rateLimit } from '@/lib/rateLimit';

/** POST /api/pass/redeem {token}: staff mark the discount as given. One use per plan and venue. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'redeem', 20);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const c = checkToken(typeof body?.token === 'string' ? body.token : '');
  if (!c.ok) return Response.json({ error: c.reason }, { status: c.reason === 'expired' ? 410 : c.reason === 'disabled' ? 503 : 400 });
  const venue = passVenue(c.itemId);
  if (!venue) return Response.json({ error: 'no deal' }, { status: 410 });
  if (!dbConfigured()) return Response.json({ error: 'not stored' }, { status: 503 });

  const used = await redeemedAt(c.planId, c.itemId);
  if (used) return Response.json({ already: true, at: hhmm(used) });
  await db().insert(schema.planEvents).values({ planId: c.planId, type: 'pass_redeemed', itemId: c.itemId, payload: { pct: venue.pct } });
  return Response.json({ already: false, at: hhmm(new Date()) }, { status: 201 });
}

