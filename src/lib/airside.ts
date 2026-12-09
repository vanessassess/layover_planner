/* Schiphol airside geography: where places and gates are, which side of passport control they are on, and
   rough walking times between them. Layout from schiphol.nl (checked 2026-12-09):
   - Lounge 1 serves flights within Schengen: gates B, C and D59-87.
   - Lounges 2 and 3 serve the other flights: gates D1-57, E, F, G and H. Holland Boulevard runs between them.
   - M gates (Schengen) leave from Lounge 3 or 4; Lounge 4 is the M side.
   Walking times are estimates for a relaxed pace, not measured routes; the plan always keeps the traveller's
   own buffer on top. */

export type Area = 'L1' | 'L2' | 'L3' | 'L4' | 'HB' | 'EF' | 'B' | 'C' | 'D-S' | 'D-N' | 'E' | 'F' | 'G' | 'H' | 'M';
export type Side = 'schengen' | 'non-schengen';

export const AREA_NAME: Record<Area, string> = {
  L1: 'Lounge 1', L2: 'Lounge 2', L3: 'Lounge 3', L4: 'Lounge 4', HB: 'Holland Boulevard', EF: 'Passage to the E and F gates',
  B: 'Pier B', C: 'Pier C', 'D-S': 'Pier D (gates D59-87)', 'D-N': 'Pier D (gates D1-57)', E: 'Pier E', F: 'Pier F', G: 'Pier G', H: 'Pier H', M: 'Pier M',
};

export const sideOf = (a: Area): Side => (['L1', 'B', 'C', 'D-S', 'L4', 'M'].includes(a) ? 'schengen' : 'non-schengen');

const PIERS = ['B', 'C', 'D-S', 'D-N', 'E', 'F', 'G', 'H', 'M'] as const;
type Pier = (typeof PIERS)[number];
const isPier = (a: Area): a is Pier => (PIERS as readonly string[]).includes(a);

/* Position along the central corridor, in walking minutes from Lounge 1, and for piers: where the pier starts
   and how far the last gate is from that start. */
const POS: Record<Area, number> = { L1: 0, C: 1, B: 2, 'D-S': 4, 'D-N': 4, L2: 7, E: 8, EF: 9, HB: 10, F: 11, L3: 13, G: 14, H: 16, M: 16, L4: 17 };
const PIER: Record<Pier, { first: number; last: number; len: number }> = {
  B: { first: 13, last: 36, len: 9 }, C: { first: 4, last: 21, len: 8 }, 'D-S': { first: 59, last: 87, len: 10 }, 'D-N': { first: 1, last: 57, len: 10 },
  E: { first: 2, last: 24, len: 9 }, F: { first: 2, last: 9, len: 6 }, G: { first: 2, last: 9, len: 7 }, H: { first: 1, last: 7, len: 3 }, M: { first: 1, last: 7, len: 3 },
};
/** a place "on pier X" is assumed near the start of the pier */
const PLACE_DEPTH = 2;

/** "D7" -> pier D1-57, "D64" -> pier D59-87, "F5" -> F. Null if the gate is not one we know. */
export function parseGate(gate: string | null | undefined): { pier: Pier; n: number } | null {
  const m = /^([A-Z])(\d+)/.exec((gate ?? '').trim().toUpperCase());
  if (!m) return null;
  const n = Number(m[2]);
  const pier = (m[1] === 'D' ? (n >= 59 ? 'D-S' : 'D-N') : m[1]) as Pier;
  return PIERS.includes(pier) ? { pier, n } : null;
}

export const gateSide = (gate: string | null | undefined): Side | null => {
  const g = parseGate(gate);
  return g ? sideOf(g.pier) : null;
};

function gateDepth(pier: Pier, n: number) {
  const p = PIER[pier];
  const f = Math.min(1, Math.max(0, (n - p.first) / Math.max(1, p.last - p.first)));
  return Math.round(2 + (p.len - 2) * f);
}

/** walking minutes from an area to a gate, or to the middle of the departure side if the gate is not known yet */
export function walkToGate(from: Area, gate: string | null | undefined, side?: Side | null): number {
  const g = parseGate(gate);
  if (!g) return Math.max(5, Math.abs(POS[from] - POS[side === 'schengen' ? 'D-S' : 'E']) + 6); // gate unknown: assume mid-pier
  const depth = gateDepth(g.pier, g.n);
  // the two halves of pier D are on different levels, but they share the pier start
  const samePier = from === g.pier;
  if (samePier) return Math.max(2, Math.abs(depth - PLACE_DEPTH));
  return Math.max(3, Math.abs(POS[from] - POS[g.pier]) + depth + (isPier(from) ? PLACE_DEPTH : 0));
}

/** walk from security / passport control to the gate, for the way back from the city */
export function gateWalkFromSecurity(gate: string | null | undefined, side: Side | null): number {
  const s = side ?? gateSide(gate);
  // Departures 1 leads to Lounge 1 (Schengen), Departures 2 and 3 to Lounges 2 and 3
  return walkToGate(s === 'schengen' ? 'L1' : 'L2', gate, s);
}

/* ---------- opening hours ---------- */

/** "06:30-21:00", "24/7", or "05:00-01:00" past midnight. Unknown hours count as open. */
export function isOpen(hours: string | undefined, minute: number): boolean {
  if (!hours || hours === '24/7') return true;
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(hours);
  if (!m) return true;
  const from = +m[1] * 60 + +m[2];
  const to = +m[3] * 60 + +m[4];
  const t = ((Math.round(minute) % 1440) + 1440) % 1440;
  return to > from ? t >= from && t < to : t >= from || t < to;
}
