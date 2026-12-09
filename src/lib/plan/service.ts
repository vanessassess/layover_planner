import 'server-only';
import { eq, and } from 'drizzle-orm';
import { ACTIVITIES, FOOD, SPACES, type Activity, type Food, type Space } from '@/data/catalog';
import { db, dbConfigured, schema } from '@/lib/db';
import { makeRanker, RANKER_VERSION, type ItemStat } from '@/lib/reco/ranker';
import { llmLive } from '@/lib/reco/llm';
import { plan as runTimeModel } from './timeModel';
import { newPlanId, type PlanRequest } from './inputs';

export async function loadCatalog(): Promise<{ acts: Activity[]; spaces: Space[]; food: Food[]; stats: ItemStat[] }> {
  if (!dbConfigured()) return { acts: ACTIVITIES, spaces: SPACES, food: FOOD, stats: [] };
  const [items, stats] = await Promise.all([
    db().select().from(schema.catalogItems).where(and(eq(schema.catalogItems.active, true), eq(schema.catalogItems.hub, 'AMS'))),
    db().select({ itemId: schema.itemStats.itemId, bonus: schema.itemStats.bonus }).from(schema.itemStats),
  ]);
  if (!items.length) return { acts: ACTIVITIES, spaces: SPACES, food: FOOD, stats }; // not seeded yet
  const of = <T,>(k: string) => items.filter((i) => i.kind === k).map((i) => i.data as T);
  return { acts: of<Activity>('activity'), spaces: of<Space>('space'), food: of<Food>('food'), stats };
}

/** paid places only if the user allows them, most matching chips first. The browser narrows this down by
    departure side, opening hours and walking time to the gate, which the server doesn't know. */
function pickSpaces(spaces: Space[], chips: string[]) {
  const sc = (s: Space) => s.tags.filter((t) => chips.includes(t)).length;
  return spaces.filter((s) => !s.paid || chips.includes('paid')).sort((a, b) => sc(b) - sc(a));
}

export async function createPlan(req: PlanRequest) {
  const { acts, spaces, food, stats } = await loadCatalog();
  const rank = makeRanker(req.interests, stats);
  // the browser re-runs the time model while the user adjusts the plan, with these scores as its ranking
  const scores = Object.fromEntries(acts.map((a) => [a.id, Math.round(rank(a) * 1000) / 1000]));
  const result = runTimeModel({
    landing: req.landing,
    boarding: req.boarding,
    buffer: req.buffer,
    transport: req.transport,
    access: req.access,
    bagsCheckedThrough: req.bagsCheckedThrough,
    carry: req.carry,
    arrivingNonSchengen: req.arrivingNonSchengen,
    visaBlocked: req.visaBlocked,
    gateWalk: req.gateWalk,
    interests: req.interests,
    swaps: req.swaps,
    adj: req.adj,
    catalog: acts,
    rank,
  });

  const explore = req.mode === 'explore' && result.verdict !== 'BLOCKED';
  const stay = req.mode === 'stay' ? { spaces: pickSpaces(spaces, req.stayChips), food } : null;

  const id = newPlanId();
  const itemIds = explore ? result.acts.map((a) => a.id) : (stay?.spaces.map((s) => s.id) ?? []);
  if (dbConfigured()) {
    await db().insert(schema.plans).values({
      id,
      mode: req.mode,
      arrivalFlight: req.arrivalFlight,
      departureFlight: req.departureFlight,
      travelDate: req.travelDate,
      inputs: req,
      verdict: result.verdict,
      cityMinutes: result.city,
      itemIds,
      rankerVersion: RANKER_VERSION,
    });
  }
  // with a live model the explanations come separately from /api/explain, so a slow model never holds up the plan
  return { id, saved: dbConfigured(), plan: result, scores, stay, liveExplain: llmLive(), rankerVersion: RANKER_VERSION };
}
