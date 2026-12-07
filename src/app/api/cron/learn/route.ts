import { sql } from 'drizzle-orm';
import { db, dbConfigured, schema } from '@/lib/db';
import { bonusFor, type ItemCounts } from '@/lib/reco/learn';

/** Nightly (vercel.json crons): recompute item_stats from plans and plan events. Protected by CRON_SECRET,
    which Vercel sends as a bearer token on cron invocations. */
export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET)
    return new Response('unauthorized', { status: 401 });
  if (!dbConfigured()) return Response.json({ error: 'database not configured' }, { status: 503 });

  const rows = await db().execute<{ item_id: string; shown: number; skipped: number; extended: number; booked: number }>(sql`
    with shown as (
      select unnest(item_ids) as item_id, count(*)::int as shown from plans group by 1
    ), ev as (
      select item_id,
        count(*) filter (where type = 'skip')::int as skipped,
        count(*) filter (where type = 'extend')::int as extended,
        count(*) filter (where type = 'booking_click')::int as booked
      from plan_events where item_id is not null group by 1
    )
    select s.item_id, s.shown, coalesce(e.skipped,0) as skipped, coalesce(e.extended,0) as extended, coalesce(e.booked,0) as booked
    from shown s left join ev e using (item_id)`);

  const counts: ItemCounts[] = rows.rows.map((r) => ({ itemId: r.item_id, shown: r.shown, skipped: r.skipped, extended: r.extended, booked: r.booked }));
  for (const c of counts) {
    const values = { ...c, bonus: bonusFor(c), updatedAt: new Date() };
    await db().insert(schema.itemStats).values(values).onConflictDoUpdate({ target: schema.itemStats.itemId, set: values });
  }
  return Response.json({ updated: counts.length });
}
