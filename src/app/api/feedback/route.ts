import { NextRequest } from 'next/server';
import { db, dbConfigured, schema } from '@/lib/db';
import { FeedbackRequest } from '@/lib/plan/inputs';
import { rateLimit } from '@/lib/rateLimit';

/** POST /api/feedback: the "How was your layover?" form. Email is kept only when the user agreed to be contacted. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'feedback', 10);
  if (limited) return limited;
  const parsed = FeedbackRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid feedback', issues: parsed.error.issues }, { status: 400 });
  const f = parsed.data;
  if (!dbConfigured()) return Response.json({ error: 'database not configured' }, { status: 503 });
  try {
    await db().insert(schema.feedback).values({ ...f, email: f.contactOk ? f.email : null });
    return new Response(null, { status: 201 });
  } catch (e) {
    console.error('feedback', e); // e.g. unknown plan id
    return Response.json({ error: 'could not store feedback' }, { status: 400 });
  }
}
