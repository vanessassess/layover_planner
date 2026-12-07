import { NextRequest } from 'next/server';
import { z } from 'zod';
import { loadCatalog } from '@/lib/plan/service';
import { explainPicks } from '@/lib/reco/llm';
import { rateLimit } from '@/lib/rateLimit';

const Body = z.object({
  ids: z.array(z.string().max(40)).min(1).max(5),
  interests: z.array(z.enum(['museum', 'food', 'cafe', 'shopping', 'sports', 'nature'])).max(6).default([]),
  access: z.boolean().default(false),
});

/** POST /api/explain: one "why this fits you" line per stop, written by the small open model.
    Separate from /api/plans so the plan shows at once and the lines arrive when the model is done. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'explain', 20);
  if (limited) return limited;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid request' }, { status: 400 });
  const { ids, interests, access } = parsed.data;
  const { acts } = await loadCatalog();
  const picked = ids.map((id) => acts.find((a) => a.id === id)).filter((a) => !!a);
  const reasons = await explainPicks(picked, { interests, access });
  return Response.json({ reasons });
}
