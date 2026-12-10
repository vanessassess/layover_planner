/* Live mode model, ported from liveModel() in the prototype. Pure: given the state and the current time
   (minutes from landing-day midnight) it returns the timeline, the head-back target and the phase.
   Rule carried over from the prototype: the head-back time never moves during the day, only the stops do. */
import type { Food } from '@/data/catalog';
import { TRANSPORT } from '@/lib/plan/timeModel';
import { fmt } from '@/lib/time';
import { arrivingNonSchengen, boarding, computePlan, gate, reportedBoarding, type Live, type State } from './state';
import { departureSide, passOf, stayPicks, stayTimes, transferStep, walkFor } from './stay';
import { gd, gq } from './maps';

/** `pass`: the venue's GateAway deal, so live mode can show the pass QR */
/** `icon`: the marker on the live timeline; `city`: the step happens in town (drawn in blue) */
export type Step = { t: number; title: string; sub: string; link: string; act?: string; ret?: boolean; pass?: Food; icon?: string; city?: boolean };
export type Phase = 'calm' | 'amber' | 'red' | 'onway' | 'done';

export type LiveModel = {
  steps: Step[];
  /** index of the first step of the way back: from here on the traveller is "on the way" */
  back: number;
  target: number; // leave the last stop / spot by
  gateArr: number; // expected arrival at the gate
  early: number; // minutes at the gate before boarding
  autoAt: number; // from this time the traveller is on the way back anyway
  lastName: string;
  walk: number;
  dep: number;
  arr: number;
  mode: 'train' | 'bus' | 'taxi' | 'stay';
  dropped: string[];
};

export const newLive = (s: State): Live => ({
  offset: 0,
  sim: false,
  back: false,
  done: false,
  extra: {},
  skipped: [],
  missed: 0,
  taxiAt: null,
  msg: '',
  baseline: { boarding: boarding(s)?.min ?? null, gate: gate(s) },
  useDelay: false,
  lastChecked: null,
  reported: [],
});

const gateName = (s: State) => (gate(s) ? `gate ${gate(s)}` : 'your gate');

export function liveModel(s: State, now: number): LiveModel {
  const lv = s.live!;
  const P = computePlan(s);
  const board = boarding(s)!.min;

  if (s.mode === 'stay') {
    const { sp, food: f, coffee: c, wantCoffee: cof, wantFood } = stayPicks(s);
    const t = stayTimes(s);
    // the walk to the gate starts at the last place of the day
    const last = wantFood && f ? f : sp;
    const walk = last ? walkFor(s, last.area) : walkFor(s, departureSide(s) === 'schengen' ? 'L1' : 'L2');
    const fLeave = t.leaveFor(walk);
    const lunch = f ? Math.max(P.land + (cof ? 60 : 45), t.orderBy(f) - 10) : 0;
    const tr = transferStep(s);
    const steps: Step[] = [
      { t: P.land, title: tr.title, sub: tr.sub, link: gq('Schiphol Airport transfer'), icon: 'plane' },
      ...(cof && c ? [{ t: P.land + 30, title: `Café break at ${c.name}`, sub: passOf(c) ? `${c.where} · ${passOf(c)}% off with your GateAway pass` : `${c.where} · ${c.kind}`, link: gq(`Schiphol Airport ${c.name}`), pass: passOf(c) ? c : undefined, icon: 'cup' }] : []),
      ...(sp ? [{ t: P.land + (cof ? 45 : 30), title: `${sp.tags.includes('quiet') || sp.tags.includes('power') ? 'Work or rest' : 'Relax'} at ${sp.name}`, sub: sp.where, link: gq(`Schiphol Airport ${sp.name}`), icon: 'laptop' }] : []),
      ...(wantFood && f ? [{ t: lunch, title: `Eat at ${f.name}`, sub: `${f.where} · order by ${fmt(t.orderBy(f))} · about ${f.wait} min wait${passOf(f) ? ` · ${passOf(f)}% off with your GateAway pass` : ''}`, link: gq(`Schiphol Airport ${f.name}`), pass: passOf(f) ? f : undefined, icon: 'fork' }] : []),
    ];
    const back = steps.length;
    if (s.access)
      steps.push(
        { t: fLeave, title: 'Go to the assistance meeting point', sub: `Be there by ${fmt(t.assistMeet)} · ask staff or press an assistance call button`, link: gq('Schiphol Airport assistance'), ret: true, icon: 'access' },
        { t: t.assistMeet, title: `With assistance to ${gateName(s)}`, sub: 'Staff take you to your gate on a step-free route', link: gq(`Schiphol Airport Gate ${gate(s) ?? ''}`), ret: true, icon: 'access' },
      );
    else steps.push({ t: fLeave, title: `Walk to ${gateName(s)}`, sub: `About ${walk} min${last ? ` from ${last.name}` : ''}, 5 min spare`, link: gq(`Schiphol Airport Gate ${gate(s) ?? ''}`), ret: true, icon: 'walk' });
    const gateArr = board - s.buffer;
    return { steps, back, target: fLeave, gateArr, early: s.buffer, autoAt: fLeave + 5, lastName: last?.name ?? 'your spot', walk, dep: fLeave, arr: gateArr, mode: 'stay', dropped: [] };
  }

  const d = P.d;
  const m = s.transport ?? 'train';
  const T = TRANSPORT[m];
  const steps: Step[] = [];
  const ns = arrivingNonSchengen(s);
  steps.push({ t: P.land, title: ns ? 'Passport control & exit' : 'Exit via Arrivals', sub: ns ? 'Follow Arrivals and Passport control.' : 'No passport control from inside Schengen. Follow Arrivals.', link: gq('Schiphol Airport Arrivals Hall'), icon: ns ? 'passport' : 'bagout' });
  if (P.locker) steps.push({ t: P.exitAt, title: 'Luggage locker, Schiphol Plaza', sub: P.bigLocker ? 'Large locker · €15 per 24 h' : 'Medium locker · €12 per 24 h', link: gq('Schiphol Plaza luggage lockers'), icon: 'suitcase' });
  steps.push(
    {
      train: { t: P.lockerEnd, title: 'Train to Amsterdam Centraal', sub: 'Platform 1 or 2 · tap in with your card · about €6.20', link: gd('Schiphol Airport station', 'Amsterdam Centraal', 'transit'), icon: 'train' },
      bus: { t: P.lockerEnd, title: 'Bus 397 to Leidseplein', sub: 'Bus platform B, Schiphol Plaza · tap in with your card · about €7 · then 15 min walk to the center', link: gd('Schiphol Plaza', 'Leidseplein Amsterdam', 'transit'), icon: 'bus' },
      taxi: { t: P.lockerEnd, title: 'Taxi to the city center', sub: 'Taxi rank in front of Schiphol Plaza · about €50 to €65', link: gd('Schiphol Airport', 'Amsterdam Centraal', 'driving'), icon: 'car' },
    }[m],
  );

  // live changes: stops shift, and a stop that would start after now and run past the head-back time is dropped
  let t = P.cityAt;
  let prev: string = T.start;
  const acts: { id: string; name: string; short: string; q: string; walk: number; walkAt: number; at: number; end: number }[] = [];
  const dropped: string[] = [];
  for (const a of P.acts) {
    if (lv.skipped.includes(a.id)) continue;
    const need = a.need + (lv.extra[a.id] ?? 0);
    const r = { id: a.id, name: a.name, short: a.short, q: a.q ?? a.name, walk: a.walk, walkAt: t, at: t + a.walk, end: t + a.walk + need };
    if (acts.length && r.walkAt > now && r.end > P.leaveBy) {
      dropped.push(a.short);
      continue;
    }
    acts.push(r);
    t = r.end;
  }
  for (const a of acts) {
    steps.push({ t: a.walkAt, title: a.name, sub: `${a.walk} min walk`, link: gd(prev, a.q, 'walking'), act: a.id, city: true });
    prev = a.q;
  }
  const back = steps.length;

  // a missed train or bus pushes the return by one departure; switching to a taxi replaces it
  const dep = P.dep + T.every * lv.missed;
  const arr = lv.taxiAt != null ? lv.taxiAt + 25 : dep + d.trainBack;
  const back0 = Math.max(P.backBy, arr);
  const gateArr = back0 + d.bag + d.security + d.passBack + d.walkGate;
  const lastShort = acts.length ? acts[acts.length - 1].short : 'your last stop';
  if (m === 'taxi') {
    steps.push({ t: P.leaveBy, title: `Get a taxi at ${lastShort}`, sub: `Book it in an app or ask the venue · be in the car by ${fmt(dep)}`, link: gd(prev, 'Schiphol Airport', 'driving'), ret: true, icon: 'car', city: true });
    steps.push({ t: dep, title: 'Taxi to Schiphol', sub: `About 25 min plus a traffic buffer · arrives around ${fmt(arr)}`, link: gd(prev, 'Schiphol Airport', 'driving'), ret: true, icon: 'car' });
  } else {
    const vh = m === 'bus' ? 'bus 397' : 'train';
    steps.push({ t: P.leaveBy, title: `Walk back to ${m === 'bus' ? 'Leidseplein' : 'Centraal'}`, sub: `${d.walkBack} min walk`, link: gd(prev, T.hub, 'walking'), ret: true, icon: 'back', city: true });
    if (lv.taxiAt != null) steps.push({ t: lv.taxiAt, title: 'Taxi to Schiphol', sub: `About 25 min · arrives around ${fmt(arr)}`, link: gd(T.hub, 'Schiphol Airport', 'driving'), ret: true, icon: 'car' });
    else
      steps.push({
        t: dep,
        title: `${fmt(dep)} ${vh} to Schiphol`,
        sub: `Arrives ${fmt(arr)}${lv.missed ? ` · next ${m === 'bus' ? 'bus' : 'train'} after the one you missed` : ''}`,
        link: gd(T.hub, m === 'bus' ? 'Schiphol Plaza' : 'Schiphol Airport station', 'transit'),
        ret: true,
        icon: m,
      });
  }
  if (P.locker) steps.push({ t: back0, title: 'Collect your bag', sub: 'Schiphol Plaza lockers', link: gq('Schiphol Plaza luggage lockers'), icon: 'suitcase' });
  steps.push({ t: back0 + d.bag, title: 'Security', sub: `About ${d.security} min`, link: gq('Schiphol Airport security'), icon: 'shield' });
  steps.push({ t: back0 + d.bag + d.security, title: 'Passport control', sub: `About ${d.passBack} min`, link: gq('Schiphol Airport passport control'), icon: 'passport' });
  steps.push({ t: gateArr - d.walkGate, title: `Walk to ${gateName(s)}`, sub: `${d.walkGate} min`, link: gq(`Schiphol Airport Gate ${gate(s) ?? ''}`), icon: 'walk' });
  return {
    steps, back, target: P.leaveBy, gateArr, early: board - gateArr, autoAt: lv.taxiAt ?? dep, lastName: lastShort,
    walk: d.walkBack, dep, arr, mode: m, dropped,
  };
}

/** calm until 30 min before the target, amber in the last 30, red once it has passed; done once boarding starts */
export function phaseOf(s: State, L: LiveModel, now: number): Phase {
  const lv = s.live!;
  if (lv.done || now >= boarding(s)!.min) return 'done';
  if (lv.back || now >= L.autoAt) return 'onway';
  const left = L.target - now;
  return left <= 0 ? 'red' : left <= 30 ? 'amber' : 'calm';
}

/** index of the step happening now */
export function currentStep(L: LiveModel, phase: Phase, now: number) {
  let cur = 0;
  L.steps.forEach((st, i) => {
    if (st.t <= now) cur = i;
  });
  return phase === 'onway' && cur < L.back ? L.back : cur;
}

/** what changed about the connecting flight since live mode started. Small shifts are noise: an estimated boarding
    time (departure − 30) is often replaced by the published one a few minutes off. */
export type FlightChange = { cancelled: boolean; gate: string | null; earlier: number; delay: number; keys: string[] };

export function flightChanges(s: State): FlightChange {
  const lv = s.live!;
  const f = s.departure.flight;
  const raw = reportedBoarding(s)?.min ?? null;
  const base = lv.baseline.boarding;
  const g = gate(s);
  const out: FlightChange = { cancelled: !!f?.cancelled, gate: null, earlier: 0, delay: 0, keys: [] };
  if (out.cancelled) out.keys.push('cancelled');
  if (lv.baseline.gate && g && g !== lv.baseline.gate) {
    out.gate = g;
    out.keys.push(`gate:${g}`);
  }
  if (raw != null && base != null) {
    if (base - raw >= 5) {
      out.earlier = base - raw;
      out.keys.push(`earlier:${raw}`);
    } else if (raw - base >= 10) {
      out.delay = raw - base;
      out.keys.push(`delay:${raw}`);
    }
  }
  return out;
}
