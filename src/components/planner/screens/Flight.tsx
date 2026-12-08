'use client';
import { useState, type ReactNode } from 'react';
import type { Flight } from '@/lib/schiphol/client';
import { amsDate, dur, fmt, minutesFromDay } from '@/lib/time';
import type { Ctx } from '../Planner';
import { boarding, departureMin, flightsReady, landingMin, type Leg, type State } from '../state';
import { BoardTile, Cta, Head, Icon } from '../ui';

/* Schiphol publicFlightState codes, newest last */
const STATE_LABEL: Record<string, string> = {
  SCH: 'Scheduled', AIR: 'In the air', EXP: 'Landing soon', FIR: 'Over the Netherlands', LND: 'Landed', FIB: 'Landed · bags coming',
  ARR: 'Arrived', DIV: 'Diverted', CNX: 'Cancelled', TOM: 'Moved to tomorrow', DEL: 'Delayed', WIL: 'Wait in lounge',
  GTO: 'Gate open', BRD: 'Boarding', GCL: 'Gate closing', GTD: 'Gate closed', DEP: 'Departed', GCH: 'Gate changed',
};
const WARN = new Set(['DEL', 'DIV', 'CNX', 'TOM', 'GCH']);

const addDay = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

async function lookup(flightNo: string, date: string, direction: 'A' | 'D'): Promise<Pick<Leg, 'flight' | 'status'>> {
  try {
    const r = await fetch(`/api/flights?${new URLSearchParams({ flight: flightNo, date, direction })}`);
    if (r.status === 404) return { flight: null, status: 'notfound' };
    if (!r.ok) return { flight: null, status: 'error' };
    const j = (await r.json()) as { flights: Flight[] };
    return j.flights[0] ? { flight: j.flights[0], status: 'found' } : { flight: null, status: 'notfound' };
  } catch {
    return { flight: null, status: 'error' };
  }
}

export function FlightScreen({ s, set, go }: Ctx) {
  const [busy, setBusy] = useState(false);
  const canSearch = s.arrival.flightNo.trim().length >= 3 && s.departure.flightNo.trim().length >= 3 && !!s.date;

  async function search() {
    setBusy(true);
    set({ arrival: { ...s.arrival, status: 'loading' }, departure: { ...s.departure, status: 'loading' }, server: null });
    const [arr, dep0] = await Promise.all([lookup(s.arrival.flightNo, s.date, 'A'), lookup(s.departure.flightNo, s.date, 'D')]);
    // an overnight connection leaves the day after landing
    const dep = dep0.status === 'notfound' ? await lookup(s.departure.flightNo, addDay(s.date, 1), 'D') : dep0;
    set({ arrival: { ...s.arrival, ...arr }, departure: { ...s.departure, ...dep }, manual: false });
    setBusy(false);
  }

  const leg = (l: Leg) => ({ ...l, flightNo: l.flightNo, flight: null, status: 'idle' as const });
  const ready = flightsReady(s);
  const land = landingMin(s);
  const b = boarding(s);
  const wrongOrder = land !== null && b !== null && b.min <= land;

  return (
    <>
      <Head title="Your flights" sub="Enter both flight numbers. We look them up live at Schiphol." />
      {!s.manual ? (
        <div className="manual-box">
          <div className="grid2">
            <label className="field">
              <span>Arriving flight (into Amsterdam)</span>
              <input value={s.arrival.flightNo} placeholder="e.g. KL1692" autoComplete="off" spellCheck={false}
                onChange={(e) => set({ arrival: { ...leg(s.arrival), flightNo: e.target.value } })} />
            </label>
            <label className="field">
              <span>Connecting flight (from Amsterdam)</span>
              <input value={s.departure.flightNo} placeholder="e.g. KL0691" autoComplete="off" spellCheck={false}
                onChange={(e) => set({ departure: { ...leg(s.departure), flightNo: e.target.value } })} />
            </label>
            <label className="field">
              <span>Day you land in Amsterdam</span>
              <input type="date" value={s.date} onChange={(e) => set({ date: e.target.value, arrival: leg(s.arrival), departure: leg(s.departure) })} />
            </label>
          </div>
          <div>
            <button className="btn secondary" onClick={search} disabled={!canSearch || busy}>
              {busy ? <span className="spin sm" /> : <Icon name="plane" />} {busy ? 'Looking up your flights' : 'Find my flights'}
            </button>
          </div>
          <LegError leg={s.arrival} label="arriving" date={s.date} />
          <LegError leg={s.departure} label="connecting" date={s.date} />
          <button className="link" onClick={() => set({ manual: true })}>
            Enter times manually instead
          </button>
        </div>
      ) : (
        <div className="manual-box">
          <div className="grid2">
            <label className="field">
              <span>Your arriving flight lands at</span>
              <input type="time" value={s.manualLanding} onChange={(e) => set({ manualLanding: e.target.value })} />
            </label>
            <label className="field">
              <span>Boarding of your connecting flight</span>
              <input type="time" value={s.manualBoarding} onChange={(e) => set({ manualBoarding: e.target.value })} />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={s.manualNonSchengen} onChange={(e) => set({ manualNonSchengen: e.target.checked })} />
            <span>I arrive from outside the Schengen area (e.g. UK, US, Asia)</span>
          </label>
          <button className="link" onClick={() => set({ manual: false })}>
            Look up my flights instead
          </button>
        </div>
      )}
      {!s.manual && s.arrival.flight && s.departure.flight ? <Itinerary s={s} /> : null}
      {ready && departureMin(s) !== null ? (
        <p className="hint">Layover: {dur((departureMin(s) ?? 0) - (land ?? 0))} from landing to departure.</p>
      ) : null}
      {wrongOrder ? <p className="warn"><Icon name="info" /><span>Your connecting flight leaves before you land. Check the flight numbers and the date.</span></p> : null}
      <Cta label="Continue" onClick={() => go('about')} disabled={!ready} hint={s.manual ? 'Enter both times to continue.' : 'Find both flights to continue.'} />
    </>
  );
}

function LegError({ leg, label, date }: { leg: Leg; label: string; date: string }) {
  if (leg.status === 'notfound')
    return (
      <p className="warn"><Icon name="info" />
        <span>We couldn&apos;t find {label} flight <b>{leg.flightNo.toUpperCase()}</b> at Schiphol on {date}. Check the number and the date, or enter the times manually.</span>
      </p>
    );
  if (leg.status === 'error')
    return <p className="warn"><Icon name="info" /><span>The flight lookup is not responding right now. Try again, or enter the times manually.</span></p>;
  return null;
}

function LegCard(p: { dir: string; f: Flight; from: string; to: string; keyLabel: string; keyVal: ReactNode; details: [string, ReactNode][]; foot?: ReactNode }) {
  const last = p.f.states[p.f.states.length - 1] ?? 'SCH';
  return (
    <article className="leg" aria-label={`${p.dir} flight ${p.f.flightName}`}>
      <div className="leg-top">
        <span className="t-label">{p.dir}</span>
        <span className={`t-status ${WARN.has(last) ? 'del' : ''}`}>{STATE_LABEL[last] ?? last}</span>
      </div>
      <div className="leg-main">
        <div className="leg-route">
          <b className="t-fn">{p.f.flightName}</b>
          <span>{p.from} <Icon name="plane" /> {p.to}</span>
          {p.f.isCodeshare ? <small>Operated as {p.f.mainFlight}</small> : null}
        </div>
        <div className="leg-key">
          <span className="t-label">{p.keyLabel}</span>
          {p.keyVal}
        </div>
      </div>
      <details className="leg-more">
        <summary>More details</summary>
        <dl className="t-grid">
          {p.details.map(([a, b]) => (
            <div key={a}><dt>{a}</dt><dd>{b}</dd></div>
          ))}
        </dl>
      </details>
      {p.foot ? <div className="leg-foot">{p.foot}</div> : null}
    </article>
  );
}

const AREA = { schengen: 'inside Schengen', eu: 'EU, outside Schengen', 'non-eu': 'outside the EU' } as const;

function Itinerary({ s }: { s: State }) {
  const a = s.arrival.flight!;
  const d = s.departure.flight!;
  const t = (iso: string | null) => (iso ? fmt(minutesFromDay(iso, s.date)) : '–');
  const landed = !!a.actual;
  const late = Math.round((Date.parse(a.actual ?? a.estimated ?? a.scheduled) - Date.parse(a.scheduled)) / 60000);
  const b = boarding(s)!;
  const nextDay = amsDate(d.scheduled) !== s.date;
  return (
    <div className="legs">
      <LegCard dir="Arriving" f={a} from={a.destinations.join(' · ')} to="AMS"
        keyLabel={landed ? 'Landed' : a.estimated ? 'Expected' : 'Scheduled'}
        keyVal={<b className="leg-time">{t(a.actual ?? a.estimated ?? a.scheduled)}</b>}
        details={[
          ['Scheduled', t(a.scheduled)],
          ['Difference', late > 5 ? `${late} min late` : late < -5 ? `${-late} min early` : 'On time'],
          ['From', `${a.destinations.join(', ')}, ${a.routeArea ? AREA[a.routeArea] : 'area unknown'}`],
          ...(a.gate ? [['Arrival gate', a.gate] as [string, string]] : []),
        ]} />
      <div className="leg-gap" aria-hidden="true"><span />Layover at Schiphol<span /></div>
      <LegCard dir="Connecting" f={d} from="AMS" to={d.destinations.join(' · ')}
        keyLabel={b.estimated ? 'Boarding (estimated)' : 'Boarding'}
        keyVal={<BoardTile time={fmt(b.min)} estimated={b.estimated} />}
        details={[
          ['Departs', `${t(d.scheduled)}${nextDay ? ' (next day)' : ''}${d.estimated ? ` · expected ${t(d.estimated)}` : ''}`],
          ['Gate', d.gate ? `${d.gate}${d.pier ? ` · Pier ${d.pier}` : ''}` : 'Not assigned yet'],
          ['To', `${d.destinations.join(', ')}, ${d.routeArea ? AREA[d.routeArea] : 'area unknown'}`],
        ]}
        foot={b.estimated ? 'Boarding time is estimated as 30 min before departure until the airline publishes it.' : 'Live data from Schiphol'} />
    </div>
  );
}
