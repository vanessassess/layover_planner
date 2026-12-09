import { describe, expect, it } from 'vitest';
import type { Flight } from '@/lib/schiphol/client';
import { currentStep, flightChanges, liveModel, newLive, phaseOf } from './live';
import { boarding, initialState, type State } from './state';

const DAY = '2026-12-08';

const flight = (over: Partial<Flight> = {}): Flight => ({
  flightName: 'KL0691', direction: 'departure', scheduled: `${DAY}T15:20:00+01:00`, estimated: null, actual: null,
  boardingExpected: `${DAY}T14:50:00+01:00`, gate: 'D7', pier: 'D', terminal: 2, states: ['SCH'], cancelled: false,
  routeArea: 'non-eu', destinations: ['YYZ'], isCodeshare: false, mainFlight: null, ...over,
});

/** an explore day: land 08:35, board 14:50 at D7, train, two interests */
function explore(): State {
  const s: State = {
    ...initialState(DAY),
    manual: true, manualLanding: '08:35', manualBoarding: '14:50', manualNonSchengen: true,
    passport: 'Canada', bags: 'yes', carry: 'small', access: false, buffer: 45,
    mode: 'explore', interests: ['museum', 'cafe'], budget: 'mid', transport: 'train',
  };
  return { ...s, live: newLive(s) };
}

/** the same flight, looked up instead of typed in, so flight changes can be tested */
function looked(f: Partial<Flight> = {}): State {
  const s: State = { ...explore(), manual: false, live: null, departure: { flightNo: 'KL691', flight: flight(), status: 'found' },
    arrival: { flightNo: 'KL588', status: 'found', flight: flight({ flightName: 'KL0588', direction: 'arrival', scheduled: `${DAY}T08:35:00+01:00`, boardingExpected: null, gate: null }) } };
  const lv = newLive(s);
  return { ...s, live: lv, departure: { ...s.departure, flight: flight(f) } };
}

describe('liveModel', () => {
  it('keeps the head-back time when a stop is extended', () => {
    const s = explore();
    const L = liveModel(s, 600);
    const act = L.steps.find((x) => x.act)!.act!;
    const L2 = liveModel({ ...s, live: { ...s.live!, extra: { [act]: 15 } } }, 600);
    expect(L2.target).toBe(L.target);
  });

  it('drops a later stop that no longer fits instead of moving the head-back time', () => {
    const s = explore();
    const L = liveModel(s, 600);
    const acts = L.steps.filter((x) => x.act);
    expect(acts.length).toBeGreaterThan(1);
    const L2 = liveModel({ ...s, live: { ...s.live!, extra: { [acts[0].act!]: 240 } } }, 600);
    expect(L2.dropped.length).toBeGreaterThan(0);
    expect(L2.target).toBe(L.target);
  });

  it('a missed train moves the return by one departure and shrinks the time at the gate', () => {
    const s = explore();
    const L = liveModel(s, 600);
    const L2 = liveModel({ ...s, live: { ...s.live!, missed: 1 } }, 600);
    expect(L2.dep).toBeGreaterThan(L.dep);
    expect(L2.early).toBeLessThan(L.early);
  });

  it('switching to a taxi replaces the train', () => {
    const s = explore();
    const L = liveModel({ ...s, live: { ...s.live!, missed: 1, taxiAt: 760 } }, 760);
    expect(L.arr).toBe(785);
    expect(L.steps.some((x) => x.title === 'Taxi to Schiphol')).toBe(true);
  });

  it('builds a stay timeline that ends at the gate', () => {
    const s0 = { ...explore(), mode: 'stay' as const, stayChips: ['quiet', 'food'] };
    const s = { ...s0, live: newLive(s0) };
    const L = liveModel(s, 600);
    expect(L.mode).toBe('stay');
    expect(L.steps.at(-1)!.title).toMatch(/gate/i);
    expect(L.gateArr).toBe(boarding(s)!.min - s.buffer);
  });
});

describe('phaseOf', () => {
  const s = explore();
  const L = liveModel(s, 600);
  it('is calm, then amber in the last 30 min, then red', () => {
    expect(phaseOf(s, L, L.target - 31)).toBe('calm');
    expect(phaseOf(s, L, L.target - 30)).toBe('amber');
    expect(phaseOf(s, L, L.target + 1)).toBe('red');
  });
  it('is on the way once the traveller says so or the ride leaves', () => {
    expect(phaseOf({ ...s, live: { ...s.live!, back: true } }, L, L.target - 60)).toBe('onway');
    expect(phaseOf(s, L, L.autoAt)).toBe('onway');
    expect(currentStep(L, 'onway', L.target - 60)).toBe(L.back);
  });
  it('is done at the gate or once boarding starts', () => {
    expect(phaseOf({ ...s, live: { ...s.live!, done: true } }, L, 600)).toBe('done');
    expect(phaseOf(s, L, boarding(s)!.min)).toBe('done');
  });
});

describe('flight changes and the delay rule', () => {
  it('reports nothing while the flight is unchanged', () => {
    expect(flightChanges(looked()).keys).toEqual([]);
  });

  it('applies earlier boarding at once', () => {
    const s = looked({ boardingExpected: `${DAY}T14:30:00+01:00` });
    expect(boarding(s)!.min).toBe(870);
    expect(flightChanges(s)).toMatchObject({ earlier: 20, keys: ['earlier:870'] });
  });

  it('keeps planning with the original time after a delay unless the traveller opts in, minus 15 min reserve', () => {
    const s = looked({ boardingExpected: `${DAY}T15:50:00+01:00` });
    expect(flightChanges(s)).toMatchObject({ delay: 60, keys: ['delay:950'] });
    expect(boarding(s)!.min).toBe(890);
    expect(boarding({ ...s, live: { ...s.live!, useDelay: true } })!.min).toBe(935);
  });

  it('ignores small shifts of the published boarding time', () => {
    expect(flightChanges(looked({ boardingExpected: `${DAY}T14:47:00+01:00` })).keys).toEqual([]);
    expect(flightChanges(looked({ boardingExpected: `${DAY}T14:58:00+01:00` })).keys).toEqual([]);
  });

  it('reports gate changes and cancellations', () => {
    expect(flightChanges(looked({ gate: 'F5' }))).toMatchObject({ gate: 'F5', keys: ['gate:F5'] });
    expect(flightChanges(looked({ cancelled: true })).keys).toEqual(['cancelled']);
  });
});

describe('stay plan by departure side', () => {
  it('only suggests places on the side of passport control the flight leaves from', async () => {
    const { stayPicks } = await import('./stay');
    const { sideOf } = await import('@/lib/airside');
    const non = { ...looked(), mode: 'stay' as const, stayChips: ['quiet', 'food', 'coffee', 'paid'] };
    const sch = { ...non, departure: { ...non.departure, flight: flight({ routeArea: 'schengen', gate: 'C10' }) } };
    for (const [s, side] of [[non, 'non-schengen'], [sch, 'schengen']] as const) {
      const p = stayPicks(s);
      expect(p.spaces.length).toBeGreaterThan(0);
      for (const x of [...p.spaces, ...p.foods, ...p.coffees]) expect(sideOf(x.area)).toBe(side);
    }
  });

  it('uses the gate for the walk back from security, at least 10 min', async () => {
    const { gateWalk, computePlan } = await import('./state');
    const near = looked({ gate: 'E2' });
    const far = looked({ gate: 'G9' });
    expect(gateWalk(near)).toBeGreaterThanOrEqual(10);
    expect(gateWalk(far)).toBeGreaterThan(gateWalk(near));
    expect(computePlan(far).d.walkGate).toBe(gateWalk(far));
  });
});

describe('GateAway pass discounts', () => {
  it('shows agreed deals to everyone and deals in discussion only when planned deals are switched on', async () => {
    const { passOf } = await import('./stay');
    expect(passOf({ pass: 10, passLive: true }, false)).toBe(10);
    expect(passOf({ pass: 10 }, false)).toBe(0);
    expect(passOf({ pass: 10 }, true)).toBe(10);
    expect(passOf({}, true)).toBe(0);
  });
});
