/* Schiphol Public Flight API (v4) client. Server-only: the client secret never reaches the browser.
   Auth: the current developer platform uses OAuth client credentials (Client ID + Client Secret exchanged for a
   30 min bearer token). The legacy app_id/app_key headers stop working when the old platform is retired.
   Field names checked against live v4 responses (December 2026). Limits: 200 requests/second, 10,000/minute.
   Codeshares come back as separate records whose mainFlight points at the operating flight. */
import 'server-only';
import { z } from 'zod';

const AUTH_URL = process.env.SCHIPHOL_AUTH_URL ?? 'https://api.auth.schiphol.nl/oauth/token';
const AUDIENCE = process.env.SCHIPHOL_AUDIENCE ?? 'https://api.schiphol.nl/public';
const API_BASE = process.env.SCHIPHOL_API_BASE ?? 'https://api.schiphol.nl/public/public-flights/v4';

export const schipholConfigured = () => !!(process.env.SCHIPHOL_CLIENT_ID && process.env.SCHIPHOL_CLIENT_SECRET);

// one token per warm function instance, refreshed 60 s before it expires
let token: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt - 60_000) return token.value;
  const res = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.SCHIPHOL_CLIENT_ID!,
      client_secret: process.env.SCHIPHOL_CLIENT_SECRET!,
      audience: AUDIENCE,
    }),
    cache: 'no-store',
  });
  if (!res.ok) throw new SchipholError(`token request failed (${res.status})`, res.status);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return token.value;
}

export class SchipholError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const RawFlight = z
  .object({
    id: z.string().optional(),
    flightName: z.string(),
    prefixIATA: z.string().nullish(),
    flightDirection: z.enum(['A', 'D']),
    scheduleDateTime: z.string(),
    mainFlight: z.string().nullish(),
    gate: z.string().nullish(),
    pier: z.string().nullish(),
    terminal: z.number().nullish(),
    expectedTimeBoarding: z.string().nullish(),
    expectedTimeGateOpen: z.string().nullish(),
    publicEstimatedOffBlockTime: z.string().nullish(),
    actualOffBlockTime: z.string().nullish(),
    estimatedLandingTime: z.string().nullish(),
    actualLandingTime: z.string().nullish(),
    publicFlightState: z.object({ flightStates: z.array(z.string()) }).nullish(),
    route: z
      .object({ destinations: z.array(z.string()).optional(), eu: z.string().nullish(), visa: z.boolean().nullish() })
      .nullish(),
  })
  .passthrough();
type RawFlight = z.infer<typeof RawFlight>;

export type Flight = {
  flightName: string;
  direction: 'arrival' | 'departure';
  scheduled: string; // ISO with offset
  estimated: string | null; // best current estimate (landing or off-block)
  actual: string | null;
  boardingExpected: string | null;
  gate: string | null;
  pier: string | null;
  terminal: number | null;
  states: string[];
  cancelled: boolean;
  /** route.eu: S = Schengen, E = EU non-Schengen, N = non-EU */
  routeArea: 'schengen' | 'eu' | 'non-eu' | null;
  destinations: string[];
  /** airport code -> city, e.g. YYZ -> Toronto, where Schiphol knows it */
  cities?: Record<string, string>;
  isCodeshare: boolean;
  mainFlight: string | null;
};

function normalize(f: RawFlight): Flight {
  const states = f.publicFlightState?.flightStates ?? [];
  const arrival = f.flightDirection === 'A';
  const area = f.route?.eu === 'S' ? 'schengen' : f.route?.eu === 'E' ? 'eu' : f.route?.eu === 'N' ? 'non-eu' : null;
  return {
    flightName: f.flightName,
    direction: arrival ? 'arrival' : 'departure',
    scheduled: f.scheduleDateTime,
    estimated: (arrival ? f.estimatedLandingTime : f.publicEstimatedOffBlockTime) ?? null,
    actual: (arrival ? f.actualLandingTime : f.actualOffBlockTime) ?? null,
    boardingExpected: f.expectedTimeBoarding ?? null,
    gate: f.gate ?? null,
    pier: f.pier ?? null,
    terminal: f.terminal ?? null,
    states,
    cancelled: states.includes('CNX'),
    routeArea: area,
    destinations: f.route?.destinations ?? [],
    cities: {},
    isCodeshare: !!f.mainFlight && f.mainFlight !== f.flightName,
    mainFlight: f.mainFlight ?? null,
  };
}

/** "KL 691" / "kl0691" -> ["KL0691", "KL691"]: spellings to try. Schiphol pads to 4 digits (KL0691, HV5951),
    so that form goes first and usually hits on the first call; the others are a fallback. */
export function flightNameCandidates(s: string): string[] {
  const m = s.toUpperCase().replace(/\s+/g, '').match(/^([A-Z0-9]{2})(\d{1,4})([A-Z]?)$/);
  if (!m) return [];
  const n = String(Number(m[2]));
  return [...new Set([n.padStart(4, '0'), n, n.padStart(3, '0')])].map((d) => `${m[1]}${d}${m[3]}`);
}

// short in-memory cache per warm instance; the route also sets CDN cache headers
const cache = new Map<string, { at: number; data: Flight[] }>();
const TTL = 2 * 60_000;

export async function findFlights(params: { flightName: string; date: string; direction?: 'A' | 'D' }): Promise<Flight[]> {
  if (!schipholConfigured()) return mockFlights(params);
  const key = JSON.stringify(params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const q = new URLSearchParams({ flightName: params.flightName, scheduleDate: params.date, includedelays: 'false', page: '0' });
  if (params.direction) q.set('flightDirection', params.direction);
  const call = async (retry: boolean): Promise<Response> => {
    const res = await fetch(`${API_BASE}/flights?${q}`, {
      headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json' },
      cache: 'no-store',
    });
    if (res.status === 401 && retry) {
      token = null;
      return call(false);
    }
    return res;
  };
  const res = await call(true);
  if (res.status === 204) return []; // no flights match
  if (!res.ok) throw new SchipholError(`flight lookup failed (${res.status})`, res.status);
  const body = (await res.json()) as { flights?: unknown[] };
  const data = (body.flights ?? []).flatMap((f) => {
    const p = RawFlight.safeParse(f);
    return p.success ? [normalize(p.data)] : [];
  });
  const names = await cityNames([...new Set(data.flatMap((f) => f.destinations))]);
  for (const f of data) f.cities = Object.fromEntries(f.destinations.filter((c) => names[c]).map((c) => [c, names[c]]));
  cache.set(key, { at: Date.now(), data });
  return data;
}

// city names never change, so they are kept for the life of the instance
const cities = new Map<string, string | null>();

/** city names for airport codes from Schiphol's destinations list; a code it doesn't know (or a failed call) is left out */
async function cityNames(codes: string[]): Promise<Record<string, string>> {
  await Promise.all(
    codes.filter((c) => /^[A-Z]{3}$/.test(c) && !cities.has(c)).map(async (c) => {
      try {
        const res = await fetch(`${API_BASE}/destinations/${c}`, { headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json' }, cache: 'no-store' });
        const j = res.ok ? ((await res.json()) as { city?: string | null; publicName?: { english?: string | null } | null }) : null;
        cities.set(c, j?.city || j?.publicName?.english || null);
      } catch {
        // leave it out this time; the next lookup tries again
      }
    }),
  );
  return Object.fromEntries(codes.flatMap((c) => (cities.get(c) ? [[c, cities.get(c)!]] : [])));
}

/* Offline/dev fallback so the app works before credentials are set: the prototype's reference trip. */
function mockFlights({ flightName, date, direction }: { flightName: string; date: string; direction?: 'A' | 'D' }): Flight[] {
  const dep: Flight = {
    flightName, direction: 'departure', scheduled: `${date}T15:20:00.000+01:00`, estimated: null, actual: null,
    boardingExpected: `${date}T14:50:00.000+01:00`, gate: 'D7', pier: 'D', terminal: 2, states: ['SCH'], cancelled: false,
    routeArea: 'non-eu', destinations: ['YYZ'], cities: { YYZ: 'Toronto' }, isCodeshare: false, mainFlight: flightName,
  };
  const arr: Flight = {
    ...dep, direction: 'arrival', scheduled: `${date}T08:35:00.000+01:00`, boardingExpected: null, gate: null,
    states: ['SCH'], routeArea: 'schengen', destinations: ['LIS'], cities: { LIS: 'Lisbon' },
  };
  return direction === 'A' ? [arr] : direction === 'D' ? [dep] : [arr, dep];
}
