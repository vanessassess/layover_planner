'use client';
import { useRef, useState, type ReactNode } from 'react';
import type { Flight } from '@/lib/schiphol/client';
import { pdfText, readTicket } from '@/lib/ticket';
import { amsDate, amsToday, dur, fmt, minutesFromDay } from '@/lib/time';
import type { Ctx } from '../Planner';
import { boarding, departureMin, flightsReady, landingMin, placeNames, type Leg, type State } from '../state';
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

type Ticket = 'idle' | 'reading' | 'done' | 'partial' | 'unreadable';

const landsAt = (f: Flight) => Date.parse(f.actual ?? f.estimated ?? f.scheduled);

/** reads the ticket, then checks the flight numbers it found against Schiphol. The date printed next to the connecting
    flight is its departure from Amsterdam, so that flight is matched first (latest date first). The arriving flight is
    then the other number that lands on that day or the day before, before the connection leaves: the date on the
    ticket for it is often its departure elsewhere, a day earlier. Returns what it could match. */
async function matchTicket(file: File) {
  const g = readTicket(await pdfText(file), amsToday());
  const cands = g.flights.slice(0, 4);
  const days = [...g.dates].reverse().slice(0, 2);
  if (!days.length) days.push(amsToday());
  type Hit = { no: string; day: string; leg: Pick<Leg, 'flight' | 'status'> };
  let dep: Hit | null = null;
  for (const no of [...cands.slice(1), cands[0]].filter(Boolean)) {
    for (const day of days) {
      const leg = await lookup(no, day, 'D');
      if (leg.flight) { dep = { no, day, leg }; break; }
    }
    if (dep) break;
  }
  let arr: Hit | null = null;
  if (dep)
    for (const no of cands.filter((n) => n !== dep!.no)) {
      for (const day of [dep.day, addDay(dep.day, -1)]) {
        const leg = await lookup(no, day, 'A');
        if (leg.flight && landsAt(leg.flight) < Date.parse(dep.leg.flight!.scheduled)) { arr = { no, day, leg }; break; }
      }
      if (arr) break;
    }
  return { g, arr, dep };
}

export function FlightScreen({ s, set, go }: Ctx) {
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<Ticket>('idle');
  const [typing, setTyping] = useState(false); // the flight-number form opens on request; the ticket upload comes first
  const file = useRef<HTMLInputElement>(null);

  async function upload(f: File | undefined) {
    if (!f) return;
    setTicket('reading');
    const shown = new Promise((r) => setTimeout(r, 1400)); // let the three reading steps play
    try {
      const { g, arr, dep } = await matchTicket(f);
      await shown;
      if (!g.flights.length) return setTicket('unreadable');
      const day = arr?.day ?? dep?.day ?? g.dates[0] ?? s.date;
      const arrNo = arr?.no ?? g.flights.find((n) => n !== dep?.no) ?? g.flights[0];
      set({
        date: day, manual: false, server: null,
        arrival: { flightNo: arrNo, ...(arr?.leg ?? { flight: null, status: 'idle' }) },
        departure: { flightNo: dep?.no ?? g.flights.find((n) => n !== arrNo) ?? '', ...(dep?.leg ?? { flight: null, status: 'idle' }) },
      });
      setTicket(arr && dep ? 'done' : 'partial');
    } catch {
      await shown;
      setTicket('unreadable');
    }
  }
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
  // open the form when asked, when the ticket could not be fully matched, or when a lookup went wrong
  const showForm = typing || ticket === 'partial' || ticket === 'unreadable'
    || [s.arrival.status, s.departure.status].some((x) => x === 'notfound' || x === 'error');

  return (
    <>
      <Head title="Your flights" sub="Upload your ticket and we read your flights." />
      {!s.manual ? (
        <div className={`upload ${ticket === 'reading' ? 'reading' : ticket === 'done' ? 'done' : ''}`}>
          <input ref={file} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          {ticket === 'reading' ? (
            <div className="scan" role="status" aria-live="polite">
              <div className="scan-doc" aria-hidden="true"><i /><i /><i /><i /><span className="scan-bar" /></div>
              <div className="scan-txt"><b>Reading your ticket</b><span className="scan-steps"><span>Finding your flights</span><span>Checking times and gates</span><span>Checking your bags</span></span></div>
            </div>
          ) : ticket === 'done' ? (
            <div className="up-ok"><Icon name="check" /><div><b>Ticket read</b><span>{s.arrival.flightNo.toUpperCase()} and {s.departure.flightNo.toUpperCase()}, found at Schiphol.</span></div></div>
          ) : (
            <>
              <button className="btn secondary" onClick={() => file.current?.click()}><Icon name="upload" /> Upload PDF ticket</button>
              {ticket === 'partial' ? <p className="hint" role="status">We read your ticket but could not match both flights at Schiphol. Check the flight numbers and the date below, then tap Find my flights.</p> : null}
              {ticket === 'unreadable' ? <p className="hint" role="status">We could not find flight numbers in this file. Type them in below.</p> : null}
            </>
          )}
        </div>
      ) : null}
      {!s.manual && !showForm && ticket !== 'done' ? (
        <button className="link form-open" onClick={() => setTyping(true)}>No PDF at hand? Enter flight details manually</button>
      ) : null}
      {!s.manual && showForm ? (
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
      ) : !s.manual ? null : (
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
      {ready && s.manual && departureMin(s) !== null ? (
        <p className="hint">Layover: {dur((departureMin(s) ?? 0) - (land ?? 0))} from landing to departure.</p>
      ) : null}
      {wrongOrder ? <p className="warn"><Icon name="info" /><span>Your connecting flight leaves before you land. Check the flight numbers and the date.</span></p> : null}
      {ticket === 'done' && !showForm ? (
        <p className="soft-note fix-data">Not the right data? <button className="link" onClick={() => setTyping(true)}>Change manually</button></p>
      ) : null}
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

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));

function LegCard(p: { dir: string; f: Flight; from: string; to: string; keyLabel: string; keyVal: ReactNode; details: [string, ReactNode][]; foot?: ReactNode }) {
  const last = p.f.states[p.f.states.length - 1] ?? 'SCH';
  return (
    <article className="leg" aria-label={`${p.dir} flight ${p.f.flightName}`}>
      <div className="leg-top">
        <span className="t-label">{p.dir} · {dayLabel(p.f.scheduled)}</span>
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
          ['From', `${placeNames(a, ', ')}, ${a.routeArea ? AREA[a.routeArea] : 'area unknown'}`],
          ...(a.gate ? [['Arrival gate', a.gate] as [string, string]] : []),
        ]} />
      <div className="leg-gap" aria-hidden="true"><span />Layover at Schiphol<span /></div>
      <LegCard dir="Connecting" f={d} from="AMS" to={d.destinations.join(' · ')}
        keyLabel={b.estimated ? 'Boarding (estimated)' : 'Boarding'}
        keyVal={<BoardTile time={fmt(b.min)} estimated={b.estimated} />}
        details={[
          ['Departs', `${t(d.scheduled)}${nextDay ? ' (next day)' : ''}${d.estimated ? ` · expected ${t(d.estimated)}` : ''}`],
          ['Gate', d.gate ? `${d.gate}${d.pier ? ` · Pier ${d.pier}` : ''}` : 'Not assigned yet'],
          ['To', `${placeNames(d, ', ')}, ${d.routeArea ? AREA[d.routeArea] : 'area unknown'}`],
        ]}
        foot={b.estimated ? 'Boarding time is estimated as 30 min before departure until the airline publishes it.' : undefined} />
    </div>
  );
}
