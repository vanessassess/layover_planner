/* What travellers did with their plans and what they told us. Pure functions over the stored rows, so they can be
   tested without a database; ./load reads the rows. */

export type PlanRow = {
  id: string; createdAt: Date; mode: 'stay' | 'explore'; verdict: string | null; itemIds: string[] | null;
  inputs: unknown; rankerVersion: string | null;
};
export type EventRow = { planId: string; createdAt: Date; type: string; itemId: string | null; payload: unknown };
export type FeedbackRow = {
  id: number; planId: string | null; createdAt: Date; confidence: string | null; times: string | null; stepsOff: string[] | null;
  followedPlan: string | null; pmf: string | null; improve: string | null; contactOk: boolean; email: string | null; context: unknown;
};
export type Rows = { plans: PlanRow[]; events: EventRow[]; feedback: FeedbackRow[]; names: Record<string, string> };

/* ---------- summary ---------- */

const count = <T,>(xs: T[], key: (x: T) => string | null | undefined) => {
  const out: Record<string, number> = {};
  for (const x of xs) {
    const k = key(x);
    if (k) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
};
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** minutes, or "HH:MM" as stored by plans from before the React planner */
const minutes = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? +v.split(':')[0] * 60 + +v.split(':')[1] : null);

export function layoverBucket(inputs: unknown): string | null {
  const landing = minutes(obj(inputs).landing);
  let boarding = minutes(obj(inputs).boarding);
  if (landing == null || boarding == null) return null;
  if (boarding <= landing) boarding += 1440; // "HH:MM" boarding the next day
  const h = (boarding - landing) / 60;
  return h < 4 ? 'under 4 h' : h < 6 ? '4 to 6 h' : h < 8 ? '6 to 8 h' : '8 h or more';
}
export const BUCKETS = ['under 4 h', '4 to 6 h', '6 to 8 h', '8 h or more'];

export type ModeFeedback = {
  n: number;
  confidence: { avg: number | null; dist: Record<string, number> };
  times: Record<string, number>;
  /** steps named as off, split by whether the estimates were too tight or too generous */
  stepsOff: { tight: Record<string, number>; loose: Record<string, number> };
  followed: Record<string, number>;
  pmf: Record<string, number>;
  /** share answering "very disappointed": the usual product/market-fit signal, 40 % is the common benchmark */
  pmfVery: number | null;
};

function modeFeedback(rows: FeedbackRow[]): ModeFeedback {
  const conf = rows.map((r) => Number(r.confidence)).filter((x) => x >= 1 && x <= 5);
  const withPmf = rows.filter((r) => r.pmf);
  const steps = (dir: string) => {
    const out: Record<string, number> = {};
    for (const r of rows) if (r.times === dir) for (const s of r.stepsOff ?? []) out[s] = (out[s] ?? 0) + 1;
    return out;
  };
  return {
    n: rows.length,
    confidence: { avg: conf.length ? conf.reduce((a, b) => a + b, 0) / conf.length : null, dist: count(conf, String) },
    times: count(rows, (r) => r.times),
    stepsOff: { tight: steps('tight'), loose: steps('loose') },
    followed: count(rows, (r) => r.followedPlan),
    pmf: count(rows, (r) => r.pmf),
    pmfVery: withPmf.length ? withPmf.filter((r) => r.pmf === 'very').length / withPmf.length : null,
  };
}

export type ItemLine = { id: string; name: string; shown: number; extend: number; skip: number; swap: number; booking: number; pass: number };

export function summarize(r: Rows, now = new Date()) {
  const planMode = new Map(r.plans.map((p) => [p.id, p.mode]));
  const planVerdict = new Map(r.plans.map((p) => [p.id, p.verdict]));
  const fbMode = (f: FeedbackRow) => (obj(f.context).mode as string | undefined) ?? (f.planId ? planMode.get(f.planId) : undefined) ?? 'unknown';
  const fbVerdict = (f: FeedbackRow) => (obj(f.context).verdict as string | undefined) ?? (f.planId ? planVerdict.get(f.planId) : undefined) ?? null;
  const weekAgo = now.getTime() - 7 * 86_400_000;
  const live = new Set(r.events.map((e) => e.planId));
  const atGate = new Set(r.events.filter((e) => e.type === 'arrived_gate').map((e) => e.planId));
  const withFeedback = new Set(r.feedback.map((f) => f.planId).filter(Boolean));

  // per item: how often it was planned and what people did with it
  const items = new Map<string, ItemLine>();
  const line = (id: string) => {
    let l = items.get(id);
    if (!l) items.set(id, (l = { id, name: r.names[id] ?? id, shown: 0, extend: 0, skip: 0, swap: 0, booking: 0, pass: 0 }));
    return l;
  };
  for (const p of r.plans) for (const id of p.itemIds ?? []) line(id).shown++;
  for (const e of r.events) {
    if (!e.itemId) continue;
    if (e.type === 'extend') line(e.itemId).extend++;
    else if (e.type === 'skip') line(e.itemId).skip++;
    else if (e.type === 'swap') line(e.itemId).swap++;
    else if (e.type === 'booking_click') line(e.itemId).booking++;
    else if (e.type === 'pass_redeemed') line(e.itemId).pass++;
  }

  const flightChanges = count(r.events.filter((e) => e.type === 'flight_change'), (e) => String(obj(e.payload).change ?? '').split(':')[0] || 'other');

  return {
    plans: {
      total: r.plans.length,
      lastWeek: r.plans.filter((p) => p.createdAt.getTime() >= weekAgo).length,
      byMode: count(r.plans, (p) => p.mode),
      byVerdict: count(r.plans, (p) => p.verdict),
      byLayover: count(r.plans, (p) => layoverBucket(p.inputs)),
      byRanker: count(r.plans, (p) => p.rankerVersion),
    },
    funnel: {
      plans: r.plans.length,
      live: r.plans.filter((p) => live.has(p.id)).length, // did something in live mode (any event)
      atGate: r.plans.filter((p) => atGate.has(p.id)).length,
      feedback: r.plans.filter((p) => withFeedback.has(p.id)).length,
    },
    events: count(r.events, (e) => e.type),
    flightChanges,
    feedback: {
      total: r.feedback.length,
      byMode: Object.fromEntries(['explore', 'stay'].map((m) => [m, modeFeedback(r.feedback.filter((f) => fbMode(f) === m))])) as Record<'explore' | 'stay', ModeFeedback>,
      all: modeFeedback(r.feedback),
    },
    items: [...items.values()].sort((a, b) => b.shown - a.shown || b.extend + b.skip + b.swap - (a.extend + a.skip + a.swap)),
    comments: r.feedback.filter((f) => f.improve?.trim()).slice(0, 50)
      .map((f) => ({ at: f.createdAt, mode: fbMode(f), verdict: fbVerdict(f), confidence: f.confidence, pmf: f.pmf, text: f.improve!.trim(), planId: f.planId })),
    contacts: r.feedback.filter((f) => f.contactOk && f.email)
      .map((f) => ({ at: f.createdAt, email: f.email!, mode: fbMode(f), pmf: f.pmf, planId: f.planId })),
  };
}
export type Summary = ReturnType<typeof summarize>;

/* ---------- CSV ---------- */

/** a spreadsheet must never run a cell as a formula: text starting with = + - @ gets a leading quote */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('|') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}
