/* Planner state: what the traveller entered, plus what the flight API and the plan API returned.
   Everything derived (times, verdict, stops) is recomputed from this with the shared time model. */
import type { Interest } from '@/data/catalog';
import type { Flight } from '@/lib/schiphol/client';
import { plan as runTimeModel, type Carry, type PlanInput, type TransportMode } from '@/lib/plan/timeModel';
import { minutesFromDay, toMin } from '@/lib/time';
import { gateSide, gateWalkFromSecurity, type Side } from '@/lib/airside';

export const ORDER = ['welcome', 'flight', 'about', 'choose', 'prefs', 'results', 'live'] as const;
export const NAMES = ['Welcome', 'Flight', 'About you', 'Your choice', 'Preferences', 'Your plan', 'Live'];
export type Screen = (typeof ORDER)[number];

export const COUNTRIES: [string, boolean][] = [
  ['Australia', false], ['Brazil', false], ['Canada', false], ['China', true], ['France', false], ['Germany', false],
  ['India', true], ['Japan', false], ['Netherlands', false], ['Nigeria', true], ['Portugal', false], ['South Africa', true],
  ['United Kingdom', false], ['United States', false],
];
export const needsVisa = (c: string) => !!COUNTRIES.find((x) => x[0] === c)?.[1];

export const STAY_CHIPS: [string, string, string][] = [
  ['quiet', 'Quiet workspace', 'quiet'], ['power', 'Power outlets', 'plug'], ['calls', 'Calls possible', 'phone'], ['food', 'Food', 'fork'],
  ['coffee', 'Café', 'cup'], ['rest', 'Rest / shower', 'bed'], ['paid', 'Paid lounge OK', 'euro'],
];
export const INTERESTS: [Interest, string, string][] = [
  ['museum', 'Museum', 'frame'], ['food', 'Food', 'fork'], ['cafe', 'Café', 'cup'], ['shopping', 'Shopping', 'basket'],
  ['sports', 'Sports', 'ball'], ['nature', 'Nature', 'leaf'],
];
export const PARTNERS: Record<string, string> = { tiqets: 'Tiqets', gyg: 'GetYourGuide', viator: 'Viator', loungepass: 'Lounge Pass', aspire: 'Aspire', yotel: 'YOTEL' };

export type Leg = { flightNo: string; flight: Flight | null; status: 'idle' | 'loading' | 'found' | 'notfound' | 'error' };

/** Live mode: everything that changes during the layover itself. Times are minutes from landing-day midnight. */
export type Live = {
  /** minutes added to the real clock: lets you preview the day before the trip */
  offset: number;
  sim: boolean;
  back: boolean; // on the way to the airport / gate
  done: boolean; // at the gate
  extra: Record<string, number>; // activity id -> extra minutes ("staying longer")
  skipped: string[];
  missed: number; // trains or buses missed on the way back
  taxiAt: number | null;
  msg: string;
  /** the connecting flight as it was when live mode started, to spot changes */
  baseline: { boarding: number | null; gate: string | null };
  useDelay: boolean; // plan with a later boarding time after a delay
  lastChecked: number | null; // epoch ms of the last flight check
  reported: string[]; // flight changes already logged as events
};

export type Feedback = {
  conf: string | null;
  times: string | null;
  steps: string[];
  follow: string | null;
  pmf: string | null;
  text: string;
  contact: boolean;
  email: string;
  status: 'idle' | 'sending' | 'sent' | 'error';
};

export const newFeedback = (): Feedback => ({ conf: null, times: null, steps: [], follow: null, pmf: null, text: '', contact: false, email: '', status: 'idle' });

export type State = {
  screen: Screen;
  date: string; // landing day, YYYY-MM-DD (Amsterdam)
  arrival: Leg;
  departure: Leg;
  manual: boolean; // flight data typed in instead of looked up
  manualLanding: string; // HH:MM
  manualBoarding: string; // HH:MM
  manualNonSchengen: boolean;
  passport: string;
  visa: boolean;
  bags: 'yes' | 'no' | 'unsure' | null;
  carry: Carry | null;
  access: boolean | null;
  buffer: number;
  mode: 'stay' | 'explore' | null;
  stayChips: string[];
  interests: Interest[];
  budget: 'budget' | 'mid' | 'premium' | null;
  transport: TransportMode | null;
  adj: Record<string, number>;
  swaps: Record<string, string>;
  space: string | null;
  food: string | null;
  coffee: string | null;
  checks: Record<string, boolean>;
  live: Live | null;
  fb: Feedback;
  /** from POST /api/plans */
  /** `live`: the server has a model writing fresh lines (LLM_LIVE=1); otherwise the stored lines are used */
  server: { id: string; saved: boolean; scores: Record<string, number>; reasons: Record<string, string>; live: boolean; key: string } | null;
};

export const initialState = (today: string): State => ({
  screen: 'welcome',
  date: today,
  arrival: { flightNo: '', flight: null, status: 'idle' },
  departure: { flightNo: '', flight: null, status: 'idle' },
  manual: false,
  manualLanding: '',
  manualBoarding: '',
  manualNonSchengen: false,
  passport: '',
  visa: false,
  bags: null,
  carry: null,
  access: null,
  buffer: 45,
  mode: null,
  stayChips: [],
  interests: [],
  budget: null,
  transport: null,
  adj: {},
  swaps: {},
  space: null,
  food: null,
  coffee: null,
  checks: {},
  live: null,
  fb: newFeedback(),
  server: null,
});

export type Action = { type: 'set'; patch: Partial<State> } | { type: 'reset'; today: string } | { type: 'reasons'; reasons: Record<string, string> };

export function reducer(s: State, a: Action): State {
  if (a.type === 'reset') return initialState(a.today);
  // merged into the latest state, since explanations arrive after the user may have moved on
  if (a.type === 'reasons') return s.server ? { ...s, server: { ...s.server, reasons: { ...s.server.reasons, ...a.reasons } } } : s;
  return { ...s, ...a.patch };
}

/* ---------- derived values ---------- */

/** landing at AMS, minutes from midnight of the landing day: actual, else estimated, else scheduled */
export function landingMin(s: State): number | null {
  if (s.manual) return s.manualLanding ? toMin(s.manualLanding) : null;
  const f = s.arrival.flight;
  if (!f) return null;
  return minutesFromDay(f.actual ?? f.estimated ?? f.scheduled, s.date);
}

/** boarding of the connecting flight. Schiphol publishes expected boarding close to departure; before that we
    assume 30 min before scheduled departure and mark it as estimated. In live mode a delay only counts once the
    traveller chooses to use it. */
export function boarding(s: State): { min: number; estimated: boolean } | null {
  const raw = rawBoarding(s);
  const base = s.live?.baseline.boarding;
  if (!raw || base == null || raw.min <= base) return raw; // earlier boarding always applies at once
  // a delay can shrink again, so we keep planning with the original time unless the traveller opts in,
  // and even then keep 15 min in reserve
  return { ...raw, min: s.live!.useDelay ? base + Math.max(0, raw.min - base - 15) : base };
}

function rawBoarding(s: State): { min: number; estimated: boolean } | null {
  if (s.manual) return s.manualBoarding ? { min: adjustNextDay(toMin(s.manualBoarding), landingMin(s)), estimated: false } : null;
  const f = s.departure.flight;
  if (!f) return null;
  if (f.boardingExpected) return { min: minutesFromDay(f.boardingExpected, s.date), estimated: false };
  return { min: minutesFromDay(f.estimated ?? f.scheduled, s.date) - 30, estimated: true };
}

/** the latest boarding time the airline reports, ignoring the delay rule above */
export const reportedBoarding = (s: State) => rawBoarding(s);

/** a manually typed boarding time earlier than landing means the next day */
const adjustNextDay = (min: number, land: number | null) => (land !== null && min <= land ? min + 1440 : min);

export function departureMin(s: State): number | null {
  if (s.manual) {
    const b = rawBoarding(s);
    return b ? b.min + 30 : null;
  }
  const f = s.departure.flight;
  return f ? minutesFromDay(f.estimated ?? f.scheduled, s.date) : null;
}

export const gate = (s: State) => (s.manual ? null : s.departure.flight?.gate ?? null);
export const gateLabel = (s: State) => gate(s) ?? 'your gate';
export const flightLabel = (s: State) => s.departure.flight?.flightName ?? (s.departure.flightNo.toUpperCase() || 'your flight');

export const arrivingNonSchengen = (s: State) =>
  s.manual ? s.manualNonSchengen : !!s.arrival.flight && s.arrival.flight.routeArea !== 'schengen';

/** the side of passport control the connecting flight leaves from; null when we can't tell (typed-in times) */
export function departureSide(s: State): Side | null {
  const f = s.manual ? null : s.departure.flight;
  if (f?.routeArea) return f.routeArea === 'schengen' ? 'schengen' : 'non-schengen';
  return gateSide(gate(s));
}

/** walk from security back to the gate on the way back from the city: at least 10 min, more for far gates */
export const gateWalk = (s: State) => Math.min(25, Math.max(10, gateWalkFromSecurity(gate(s), departureSide(s))));

export const flightsReady = (s: State) => landingMin(s) !== null && boarding(s) !== null && boarding(s)!.min > landingMin(s)!;

export function planInput(s: State): PlanInput {
  const scores = s.server?.scores;
  return {
    landing: landingMin(s) ?? 0,
    boarding: boarding(s)?.min ?? 0,
    buffer: s.buffer,
    transport: s.transport ?? 'train',
    access: !!s.access,
    bagsCheckedThrough: s.bags === 'yes',
    carry: s.carry === 'large' ? 'large' : s.carry === 'medium' ? 'medium' : s.carry === 'none' ? 'none' : 'small',
    arrivingNonSchengen: arrivingNonSchengen(s),
    visaBlocked: needsVisa(s.passport) && !s.visa,
    gateWalk: gateWalk(s),
    interests: s.interests,
    swaps: s.swaps,
    adj: s.adj,
    rank: scores ? (a) => scores[a.id] ?? 0 : undefined,
  };
}

export const computePlan = (s: State) => runTimeModel(planInput(s));

/** the request body for POST /api/plans; `key` tells whether a saved plan still matches the inputs */
export function planRequest(s: State) {
  const i = planInput(s);
  const body = {
    mode: s.mode!,
    travelDate: s.date,
    arrivalFlight: s.arrival.flight?.flightName,
    departureFlight: s.departure.flight?.flightName,
    landing: i.landing,
    boarding: i.boarding,
    buffer: i.buffer,
    transport: i.transport,
    access: i.access,
    bagsCheckedThrough: i.bagsCheckedThrough,
    carry: i.carry,
    arrivingNonSchengen: i.arrivingNonSchengen,
    visaBlocked: i.visaBlocked,
    gateWalk: i.gateWalk,
    interests: s.interests,
    stayChips: s.stayChips,
    budget: s.budget ?? 'mid',
  };
  return { body, key: JSON.stringify(body) };
}
