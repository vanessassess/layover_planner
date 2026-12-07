import { NextRequest } from 'next/server';
import { PlanRequest } from '@/lib/plan/inputs';
import { createPlan } from '@/lib/plan/service';
import { rateLimit } from '@/lib/rateLimit';

/** POST /api/plans: run the time model + recommender, store the plan, return it with its GA-XXXXXX id. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'plans', 20);
  if (limited) return limited;
  const parsed = PlanRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid plan request', issues: parsed.error.issues }, { status: 400 });
  try {
    return Response.json(await createPlan(parsed.data), { status: 201 });
  } catch (e) {
    console.error('createPlan', e);
    return Response.json({ error: 'could not create plan' }, { status: 500 });
  }
}
