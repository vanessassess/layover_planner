import { NextRequest } from 'next/server';
import { z } from 'zod';
import { findFlights, flightNameCandidates, schipholConfigured, SchipholError } from '@/lib/schiphol/client';
import { rateLimit } from '@/lib/rateLimit';

const Query = z.object({
  flight: z.string().min(3).max(10),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  direction: z.enum(['A', 'D']).optional(),
});

/** GET /api/flights?flight=KL0691&date=2026-12-07&direction=D */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, 'flights', 30);
  if (limited) return limited;

  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return Response.json({ error: 'invalid query', issues: parsed.error.issues }, { status: 400 });
  const { flight, date, direction } = parsed.data;

  const names = flightNameCandidates(flight);
  if (!names.length) return Response.json({ error: 'unrecognised flight number' }, { status: 400 });

  try {
    for (const flightName of names) {
      const flights = await findFlights({ flightName, date, direction });
      if (flights.length) {
        return Response.json(
          { source: schipholConfigured() ? 'schiphol' : 'mock', flights },
          // let Vercel's CDN absorb repeat lookups; flight status moves slowly enough for 2 min
          { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=60' } },
        );
      }
    }
    return Response.json({ source: 'schiphol', flights: [] }, { status: 404 });
  } catch (e) {
    const status = e instanceof SchipholError ? e.status : 500;
    console.error('flight lookup', e);
    // 403 from Schiphol = API subscription not approved yet
    return Response.json({ error: status === 403 ? 'flight API access not approved yet' : 'flight lookup failed' }, { status: 502 });
  }
}
