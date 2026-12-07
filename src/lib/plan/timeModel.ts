/* The GateAway time model, ported 1:1 from plan() in prototype/prototype_index.html.
   Pure functions, no globals: the same inputs always give the same plan. All times are minutes since midnight
   (local Amsterdam time). This decides whether someone makes their flight, so it stays rule-based and tested:
   the recommender may reorder activities, never change these numbers. */
import { ACTIVITIES, type Activity, type Interest } from '@/data/catalog';

export type TransportMode = 'train' | 'bus' | 'taxi';
export type Carry = 'none' | 'small' | 'medium' | 'large';
export type Verdict = 'SAFE' | 'MARGINAL' | 'UNSAFE' | 'BLOCKED';

export const TRANSPORT = {
  train: { out: 25, back: 15, every: 10, at: 3, walkBack: 13, hub: 'Amsterdam Centraal', start: 'Amsterdam Centraal' },
  // bus 397 stops at Leidseplein: the 15 min walk to the center is part of each leg
  bus: { out: 50, back: 30, every: 10, at: 7, walkBack: 18, hub: 'Leidseplein', start: 'Dam Square Amsterdam' },
  // taxi: no timetable, but traffic is unpredictable, so the way back carries a 15 min buffer (+10 at peak hour)
  taxi: { out: 30, back: 40, every: 0, at: 0, walkBack: 5, hub: 'Amsterdam Centraal', start: 'Amsterdam Centraal' },
} as const;

export const SAFE_CITY_MIN = 120;
export const MARGINAL_CITY_MIN = 75;
export const SHORT_LAYOVER_MIN = 4 * 60;

export type PlanInput = {
  landing: number; // landing time at AMS
  boarding: number; // boarding time of the onward flight
  buffer: number; // personal safety buffer before boarding, minutes
  transport?: TransportMode;
  access?: boolean; // needs step-free routes / assistance
  bagsCheckedThrough?: boolean; // false = has to collect and re-check bags
  carry?: Carry;
  arrivingNonSchengen?: boolean;
  visaBlocked?: boolean; // passport needs a Schengen visa and the user has none
  interests?: Interest[];
  swaps?: Record<string, string>; // original activity id -> replacement id
  adj?: Record<string, number>; // per-step user adjustments in minutes (passOut, locker, walk_<id>, act_<id>, ...)
  catalog?: Activity[];
  /** optional ranking (e.g. from the recommender); defaults to the prototype's interest-overlap score */
  rank?: (a: Activity) => number;
};

export type Durations = {
  passOut: number; locker: number; trainOut: number; walkBack: number; trainBack: number;
  bag: number; security: number; passBack: number; walkGate: number;
};

export type Timeline = {
  d: Durations; land: number; gateAt: number; backBy: number; dep: number; arr: number; leaveBy: number;
  exitAt: number; lockerEnd: number; cityAt: number; city: number; peak: boolean;
};

export type PlannedActivity = Activity & { walkAt: number; at: number; end: number };

export type Plan = Timeline & {
  v0: Verdict; verdict: Verdict; why: '' | 'time' | 'train' | 'visa';
  over: number; acts: PlannedActivity[]; actEnd: number; baseCity: number;
  locker: boolean; bigLocker: boolean; needsBags: boolean;
};

const mod = (a: number, m: number) => ((a % m) + m) % m;

export function buildTimeline(input: PlanInput, peak: boolean, useAdj: boolean): Timeline {
  const T = TRANSPORT[input.transport ?? 'train'];
  const pwd = !!input.access;
  const nb = !input.bagsCheckedThrough;
  const locker = !['small', 'none'].includes(input.carry ?? 'small') || nb;
  const A = (k: string) => (useAdj ? input.adj?.[k] ?? 0 : 0);
  const d: Durations = {
    passOut: Math.max(0, (input.arrivingNonSchengen ? 40 : 20) + (pwd ? 15 : 0) + (nb ? 30 : 0) + A('passOut')),
    locker: locker ? Math.max(0, 15 + A('locker')) : 0,
    trainOut: Math.max(10, T.out + (pwd ? 5 : 0) + A('trainOut')),
    walkBack: Math.max(0, T.walkBack + A('walkBack')),
    trainBack: Math.max(5, T.back + (!T.every && peak ? 10 : 0) + A('trainBack')),
    bag: locker ? Math.max(0, 5 + A('bag')) : 0,
    security: Math.max(5, 20 + (pwd ? 10 : 0) + (nb ? 30 : 0) + (peak ? 20 : 0) + A('security')),
    passBack: Math.max(5, 15 + A('passBack')),
    walkGate: Math.max(0, 15 + (pwd ? 10 : 0) + A('walkGate')),
  };
  const land = input.landing;
  const gateAt = input.boarding - input.buffer;
  // back at Schiphol by = boarding - buffer - walk - passport - security - bag pickup
  const backBy = gateAt - d.walkGate - d.passBack - d.security - d.bag;
  // latest ride arriving at least 2 min before that; trains leave Centraal at :03, :13 ...; a taxi leaves when you do
  const depLimit = backBy - 2 - d.trainBack;
  const dep = T.every ? depLimit - mod(depLimit - T.at, T.every) : depLimit;
  const arr = dep + d.trainBack;
  const leaveBy = dep - d.walkBack;
  const exitAt = land + d.passOut;
  const lockerEnd = exitAt + d.locker;
  const cityAt = lockerEnd + d.trainOut;
  return { d, land, gateAt, backBy, dep, arr, leaveBy, exitAt, lockerEnd, cityAt, city: leaveBy - cityAt, peak };
}

export function allowedActivity(a: Activity, access?: boolean) {
  if (access && !a.stepFree) return false;
  if (a.pwdOnly && !access) return false;
  return true;
}

export const interestScore = (interests: Interest[]) => (a: Activity) =>
  a.tags.filter((t) => interests.includes(t)).length;

/** Greedy pick of up to 3 activities that fit the city time, then put in route order.
    Variety rule: while some chosen interest has no stop yet, the best-ranked stop that adds a new interest
    goes first, so "museum + café" never turns into three cafés. */
export function pickActivities(input: PlanInput, budget: number): Activity[] {
  const catalog = input.catalog ?? ACTIVITIES;
  const interests = input.interests ?? [];
  const base = interestScore(interests);
  const sc = input.rank ?? base;
  const ranked = catalog.filter((a) => allowedActivity(a, input.access)).sort((a, b) => sc(b) - sc(a) || a.order - b.order);
  const out: Activity[] = [];
  const covered = new Set<Interest>();
  const fresh = (a: Activity) => a.tags.some((t) => interests.includes(t) && !covered.has(t));
  let used = 0;
  while (out.length < 3) {
    let fits = ranked.filter((a) => !out.includes(a) && used + a.walk + a.need <= budget);
    // no unrelated filler once there are two stops (interest overlap, not model score, decides this)
    if (out.length >= 2) fits = fits.filter((a) => base(a) > 0);
    const next = fits.find(fresh) ?? fits[0];
    if (!next) break;
    out.push(next);
    used += next.walk + next.need;
    next.tags.forEach((t) => covered.add(t));
  }
  const swaps = input.swaps ?? {};
  const res = out.map((a) => (swaps[a.id] && catalog.find((x) => x.id === swaps[a.id])) || a);
  return res.filter((a, i) => res.findIndex((x) => x.id === a.id) === i).sort((a, b) => a.order - b.order);
}

export function plan(input: PlanInput): Plan {
  let v0: Verdict;
  let peak = false;
  let why: Plan['why'] = '';
  if (input.arrivingNonSchengen && input.visaBlocked) {
    v0 = 'BLOCKED';
    why = 'visa';
  } else {
    const b = buildTimeline(input, false, false);
    if (b.city >= SAFE_CITY_MIN) v0 = 'SAFE';
    else if (b.city >= MARGINAL_CITY_MIN) {
      peak = true;
      v0 = buildTimeline(input, true, false).city >= MARGINAL_CITY_MIN ? 'MARGINAL' : 'UNSAFE';
      if (v0 === 'UNSAFE') why = 'time';
    } else {
      v0 = 'UNSAFE';
      why = 'time';
    }
  }
  const base = buildTimeline(input, peak, false);
  const p = buildTimeline(input, peak, true);
  // activities are chosen from the suggested plan so they stay put while the user adjusts
  let t = p.cityAt;
  const acts: PlannedActivity[] = pickActivities(input, base.city).map((a) => {
    const walk = Math.max(0, a.walk + (input.adj?.['walk_' + a.id] ?? 0));
    const need = Math.max(5, a.need + (input.adj?.['act_' + a.id] ?? 0));
    const r = { ...a, walk, need, walkAt: t, at: t + walk, end: t + walk + need };
    t = r.end;
    return r;
  });
  const over = t - p.leaveBy;
  const verdict: Verdict = v0 === 'SAFE' && over > 0 ? 'MARGINAL' : v0;
  const nb = !input.bagsCheckedThrough;
  const locker = !['small', 'none'].includes(input.carry ?? 'small') || nb;
  return { ...p, v0, verdict, why, over, acts, actEnd: t, baseCity: base.city, locker, bigLocker: input.carry === 'large' || nb, needsBags: nb };
}

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const fmt = (min: number) => `${String(Math.floor(mod(min, 1440) / 60)).padStart(2, '0')}:${String(mod(min, 60)).padStart(2, '0')}`;
