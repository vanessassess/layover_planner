import 'server-only';
import { eq, and } from 'drizzle-orm';
import { ACTIVITIES, FOOD, SPACES, type Activity, type Food, type Space } from '@/data/catalog';
import { db, dbConfigured, schema } from '@/lib/db';
import { makeRanker, RANKER_VERSION, type ItemStat } from '@/lib/reco/ranker';
import { explainPicks } from '@/lib/reco/llm';
import { plan as runTimeModel, toMin } from './timeModel';
import { newPlanId, type PlanRequest } from './inputs';

async function loadCatalog(): Promise<{ acts: Activity[]; spaces: Space[]; food: Food[]; stats: ItemStat[] }> {
  if (!dbConfigured()) return { acts: ACTIVITIES, spaces: SPACES, food: FOOD, stats: [] };
  const [items, stats] = await Promise.all([
    db().select().from(schema.catalogItems).where(and(eq(schema.catalogItems.active, true), eq(schema.catalogItems.hub, 'AMS'))),
    db().select({ itemId: schema.itemStats.itemId, bonus: schema.itemStats.bonus }).from(schema.itemStats),
  ]);
  if (!items.length) return { acts: ACTIVITIES, spaces: SPACES, food: FOOD, stats }; // not seeded yet
  const of = <T,>(k: string) => items.filter((i) => i.kind === k).map((i) => i.data as T);
  return { acts: of<Activity>('activity'), spaces: of<Space>('space'), food: of<Food>('food'), stats };
}

/** Same rule as the prototype: paid places only if the user allows them, most matching chips first, then closest. */
function pickSpaces(spaces: Space[], chips: string[]) {
  const sc = (s: Space) => s.tags.filter((t) => chips.includes(t)).length;
  return spaces.filter((s) => !s.paid || chips.includes('paid')).sort((a, b) => sc(b) - sc(a) || a.walk - b.walk).slice(0, 3);
}

export async function createPlan(req: PlanRequest) {
  const { acts, spaces, food, stats } = await loadCatalog();
  const result = runTimeModel({
    landing: toMin(req.landing),
    boarding: toMin(req.boarding),
    buffer: req.buffer,
    transport: req.transport,
    access: req.access,
    bagsCheckedThrough: req.bagsCheckedThrough,
    carry: req.carry,
    arrivingNonSchengen: req.arrivingNonSchengen,
    visaBlocked: req.visaBlocked,
    interests: req.interests,
    swaps: req.swaps,
    adj: req.adj,
    catalog: acts,
    rank: makeRanker(req.interests, stats),
  });

  const explore = req.mode === 'explore' && result.verdict !== 'BLOCKED';
  const reasons = explore ? await explainPicks(result.acts, { interests: req.interests, cityMinutes: result.city, access: req.access }) : {};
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
  return { id, saved: dbConfigured(), plan: result, reasons, stay, rankerVersion: RANKER_VERSION };
}
