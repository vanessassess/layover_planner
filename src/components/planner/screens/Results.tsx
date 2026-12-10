'use client';
import { useEffect, useRef, useState, Fragment } from 'react';
import { ACTIVITIES, type Activity, type Booking, type Food, type Space } from '@/data/catalog';
import { allowedActivity, TRANSPORT, type Plan } from '@/lib/plan/timeModel';
import { reasonFor } from '@/lib/reco/reasons';
import { passOf, stayPicks, stayTimes, walkFor } from '../stay';
import { logEvent } from '../events';
import { newLive } from '../live';
import { dur, fmt } from '@/lib/time';
import type { Ctx } from '../Planner';
import { arrivingNonSchengen, boarding, computePlan, gateLabel, INTERESTS, PARTNERS, planRequest, type State } from '../state';
import { PassSheet } from '../PassSheet';
import { Cta, Dots, gd, gq, Head, Icon, MapLink, Sheet } from '../ui';
import { AssistNote, BufferField } from './About';

type SheetKind = { kind: 'buffer' } | { kind: 'swap'; id: string } | { kind: 'stay'; k: 'space' | 'food' | 'coffee' } | { kind: 'pass'; food: Food } | null;

/** Saves the plan once per set of inputs and brings back the ranking scores and the "why this fits" lines. */
function useServerPlan({ s, set }: Ctx) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const { body, key } = planRequest(s);
  const fresh = s.server?.key === key;
  useEffect(() => {
    if (fresh) return;
    let cancelled = false;
    fetch('/api/plans', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { id: string; saved: boolean; scores: Record<string, number>; liveExplain: boolean }) => {
        if (!cancelled) set({ server: { id: j.id, saved: j.saved, scores: j.scores, reasons: {}, live: j.liveExplain, key } });
      })
      .catch(() => !cancelled && setFailedKey(key)); // the plan still works with the local ranking
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fresh]);
  return fresh ? 'idle' : failedKey === key ? 'error' : 'loading';
}

/** Only with a live model (LLM_LIVE=1 on the server): fetches fresh "why this fits you" lines for the stops on
    screen. Without one, the lines written ahead of time (reasons.json) are shown straight away. */
function useReasons({ s, addReasons }: Ctx, ids: string[]) {
  const asked = useRef(new Set<string>());
  const key = s.server?.live ? ids.filter((id) => !(id in s.server!.reasons)).join(',') : '';
  useEffect(() => {
    const want = key ? key.split(',').filter((id) => !asked.current.has(id)) : [];
    if (!want.length) return;
    want.forEach((id) => asked.current.add(id));
    fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: want, interests: s.interests, access: !!s.access }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { reasons: Record<string, string> }) => addReasons(j.reasons))
      .catch(() => {}); // the catalog description stays
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** partner link with our referral and the plan id as sub_id, so a booking can be matched to the plan */
const bookUrl = (s: State, b: Booking, id: string) =>
  `${b.url}${b.url.includes('?') ? '&' : '?'}ref=gateaway&sub_id=${encodeURIComponent(`${s.server?.id ?? 'GA-LOCAL'}-${id}`)}`;

/** booking button for a partner. The commission is said right under it, before the click; the info button explains it */
function BookLink({ s, b, id }: { s: State; b: Booking; id: string }) {
  const [why, setWhy] = useState(false);
  return (
    <div className="act-book">
      <a className="btn small secondary" href={bookUrl(s, b, id)} target="_blank" rel="noopener sponsored" onClick={() => logEvent(s, 'booking_click', id)}>
        <Icon name="ticket" />
        {b.label}
      </a>
      <span className="aff">
        via {PARTNERS[b.p]} · we earn a commission
        <button className="aff-i" aria-label="How we earn money" onClick={() => setWhy(true)}><Icon name="info" /></button>
      </span>
      {why ? (
        <Sheet title="How we earn money" onClose={() => setWhy(false)}>
          <div className="aff-why">
          <p>When you book through GateAway, {PARTNERS[b.p]} pays us a small commission. The price for you stays the same.</p>
          <p>It never changes which stops we suggest or your times: we pick stops only by your interests and the time you have.</p>
          </div>
          <button className="btn primary" onClick={() => setWhy(false)}>Got it</button>
        </Sheet>
      ) : null}
    </div>
  );
}

/** the category a stop is shown under: the first of its tags the traveller picked, else its main tag */
const actCat = (a: Activity, interests: string[]) =>
  INTERESTS.find(([id]) => id === (a.tags.find((t) => interests.includes(t)) ?? a.tags[0])) ?? INTERESTS[0];

export function Results(ctx: Ctx) {
  const status = useServerPlan(ctx);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const { s } = ctx;
  const loading = status === 'loading' && !s.server;
  return (
    <>
      {loading ? (
        <>
          <Head title={s.mode === 'stay' ? 'Your stay plan' : 'Your city plan'} />
          <p className="hint" role="status"><span className="spin sm" /> Building your plan</p>
        </>
      ) : s.mode === 'stay' ? (
        <Stay {...ctx} open={setSheet} />
      ) : (
        <Explore {...ctx} open={setSheet} />
      )}
      {sheet?.kind === 'buffer' ? (
        <Sheet title="Time at the gate" onClose={() => setSheet(null)}>
          <BufferField s={s} set={ctx.set} />
          <button className="btn primary" onClick={() => setSheet(null)}>Done</button>
        </Sheet>
      ) : null}
      {sheet?.kind === 'swap' ? <SwapSheet {...ctx} id={sheet.id} close={() => setSheet(null)} /> : null}
      {sheet?.kind === 'stay' ? <StaySwapSheet {...ctx} k={sheet.k} close={() => setSheet(null)} /> : null}
      {sheet?.kind === 'pass' ? <PassSheet planId={s.server?.saved ? s.server.id : null} food={sheet.food} close={() => setSheet(null)} /> : null}
    </>
  );
}

type Open = { open: (s: SheetKind) => void };

/* ---------- shared pieces ---------- */

function Anchor({ s, open }: { s: State } & Open) {
  const b = boarding(s)!;
  return (
    <span className="v-anchor">
      Boarding <b>{fmt(b.min)}{b.estimated ? ' (estimated)' : ''}</b> at {gateLabel(s) === 'your gate' ? 'your gate' : `gate ${gateLabel(s)}`} · you&apos;ll be there {s.buffer} min early ·{' '}
      <button className="link" onClick={() => open({ kind: 'buffer' })}>change</button>
    </span>
  );
}

function Verdict({ s, P, open }: { s: State; P: Plan } & Open) {
  const cls = { SAFE: 'safe', MARGINAL: 'marg', UNSAFE: 'unsafe', BLOCKED: 'blocked' }[P.verdict];
  let main: string;
  let why = '';
  if (P.verdict === 'UNSAFE') {
    main = 'Stay airside today';
    why = `Only ${dur(Math.max(0, P.baseCity))} in the city after the airport steps. Too little to go and come back safely.`;
  } else {
    main = `Be back at Schiphol by ${fmt(P.backBy)}`;
    why = [P.peak ? 'Peak hour at security adds 20 min.' : '', P.over > 0 ? `Your stops run ${P.over} min past ${fmt(P.leaveBy)}.` : ''].filter(Boolean).join(' ');
  }
  return (
    <section className={`verdict ${cls}`} aria-live="polite">
      <span className="v-tag">{P.verdict}</span>
      <div className="v-main">
        <b>{main}</b>
        {why ? <span className="v-why">{why}</span> : null}
        <Anchor s={s} open={open} />
      </div>
    </section>
  );
}

function Saved({ s, set, go }: Ctx) {
  if (!s.server) return null;
  // resume a live day already under way, otherwise start fresh from this plan
  const start = () => {
    if (!s.live || s.live.done) set({ live: newLive(s) });
    go('live');
  };
  return <Cta label={s.live && !s.live.done ? 'Back to live mode' : 'Start my layover'} onClick={start} />;
}

/* ---------- explore ---------- */

const costOf = (a: Activity, s: State) => (typeof a.cost === 'string' ? a.cost : a.cost[s.budget ?? 'mid']);

/** timeline marker of a plan step: start time and duration on the left (wide screens), an icon on the line */
function Mark({ icon, t, d, city }: { icon: string; t: number; d: number; city?: boolean }) {
  return (
    <>
      <span className="tl-time" aria-hidden="true"><time>{fmt(t)}</time><small>{dur(d)}</small></span>
      <span className={`tl-ic${city ? ' city' : ''}`} aria-hidden="true"><Icon name={icon} /></span>
    </>
  );
}

/** a thin divider between the parts of the day: airport, city, airport again */
const Zone = ({ icon, label, city }: { icon: string; label: string; city?: boolean }) => (
  <li className={`zone${city ? ' city' : ''}`}><Icon name={icon} />{label}</li>
);

function Explore(ctx: Ctx & Open) {
  const { s, set, open } = ctx;
  const P = computePlan(s);
  useReasons(ctx, P.acts.map((a) => a.id));
  const d = P.d;
  const b = boarding(s)!;
  const head = <Head title="Your city plan" sub={`Every step counts back from boarding at ${fmt(b.min)}.`} />;
  if (P.v0 === 'UNSAFE' || P.v0 === 'BLOCKED')
    return (
      <>
        {head}
        <Verdict s={s} P={P} open={open} />
        <Cta label="Show my Stay plan" onClick={() => set({ mode: 'stay', stayChips: s.stayChips.length ? s.stayChips : ['quiet', 'power', 'food'], server: null })} />
      </>
    );

  const m = s.transport ?? 'train';
  const T = TRANSPORT[m];
  const last = P.acts[P.acts.length - 1];
  const ns = arrivingNonSchengen(s);
  const extras = [s.access ? '+15 min extra time included' : '', P.needsBags ? '+30 min to collect your checked bags' : ''].filter(Boolean).join(', ');
  const gateTxt = gateLabel(s) === 'your gate' ? 'your gate' : `gate ${gateLabel(s)}`;
  const out = {
    train: ['Train to Amsterdam Centraal', <>Platform 1 or 2, right below Schiphol Plaza. Tap in with a contactless bank card or phone, tap out at Centraal. About <b>€6.20</b>. 15 min ride, a train every 10 min.</>, gd('Schiphol Airport station', 'Amsterdam Centraal', 'transit'), 'Open in Google Maps (transit)'],
    bus: ['Bus 397 to Leidseplein', <>Bus platform B at Schiphol Plaza. Tap in with a contactless bank card. About <b>€7</b>. 30 min ride, a bus about every 10 min, then a 15 min walk to the center.</>, gd('Schiphol Plaza', 'Leidseplein Amsterdam', 'transit'), 'Open in Google Maps (transit)'],
    taxi: ['Taxi to the city center', <>Official taxi rank in front of Schiphol Plaza, card payment in every car. About <b>€50 to €65</b>. 25 min without traffic, drop-off at Amsterdam Centraal.</>, gd('Schiphol Airport', 'Amsterdam Centraal', 'driving'), 'Open in Google Maps (driving)'],
  }[m] as [string, React.ReactNode, string, string];
  const backTxt = {
    train: <>Walk {d.walkBack} min to Centraal and take the <b>{fmt(P.dep)}</b> train (arrives {fmt(P.arr)}).</>,
    bus: <>Walk {d.walkBack} min to Leidseplein and take the <b>{fmt(P.dep)}</b> bus 397 (arrives {fmt(P.arr)}). Buses leave about every 10 min.</>,
    taxi: <>Book or hail a taxi at {last ? last.short : 'your last stop'}: be in the car by <b>{fmt(P.dep)}</b>. {d.trainBack} min to Schiphol including a traffic buffer (arrives {fmt(P.arr)}).</>,
  }[m];
  const adj = (k: string, delta: number) => set({ adj: { ...s.adj, [k]: (s.adj[k] ?? 0) + delta } });
  // each walk starts where the previous stop was
  const froms = P.acts.map((_, i) => (i === 0 ? T.start : (P.acts[i - 1].q ?? P.acts[i - 1].name)));

  return (
    <>
      {head}
      <Verdict s={s} P={P} open={open} />
      {s.access ? (
        <div className="info"><Icon name="info" />
          <div><b>Planned step-free.</b> Extra time is built into every airport step, and all city stops have no steps. Free airport assistance can meet you at arrival and again at Schiphol Plaza on your way back: request it ideally 48 h before your flight.</div>
        </div>
      ) : null}
      <ol className="plan tl">
        <Zone icon="plane" label="At Schiphol" />
        <li>
          <Mark icon={ns ? 'passport' : 'bagout'} t={P.land} d={d.passOut} />
          <div className="step-h"><h4>{ns ? 'Passport control & exit' : 'Exit via Arrivals'}</h4><span className="when">{fmt(P.land)} · {dur(d.passOut)}</span></div>
          <p>
            {ns ? 'Follow the signs for Arrivals and Passport control. Keep your passport ready.' : 'You arrive from inside Schengen: no passport control on the way out. Follow the signs for Arrivals and Schiphol Plaza.'}
            {extras ? <> <b>{extras}.</b></> : null}
          </p>
        </li>
        {/* no locker needed (small bag or none): the step is left out, the plan goes straight to the ride */}
        {P.locker ? (
          <li>
            <Mark icon="suitcase" t={P.exitAt} d={d.locker} />
            <div className="step-h"><h4>Luggage lockers · Schiphol Plaza</h4><span className="when">{fmt(P.exitAt)} · {dur(d.locker)}</span></div>
            <p>{P.bigLocker ? 'Large' : 'Medium'} locker, <b>{P.bigLocker ? '€15' : '€12'} per 24 h</b> (medium €12, large €15). Pay by card and keep the code.{P.needsBags ? ' Your checked bag comes off the belt here, so it goes in the locker too.' : ''}</p>
            <MapLink url={gq('Schiphol Plaza luggage lockers')} />
          </li>
        ) : null}
        <li>
          <Mark icon={m === 'taxi' ? 'car' : m} t={P.lockerEnd} d={d.trainOut} />
          <div className="step-h"><h4>{out[0]}</h4><span className="when">{fmt(P.lockerEnd)} · {dur(d.trainOut)}</span></div>
          {m !== 'taxi' ? <p className="tap"><Icon name="contactless" /><span><b>Tap to pay:</b> hold a contactless bank card or your phone to the reader when you get on and again when you get off. No ticket needed.</span></p> : null}
          <p>{out[1]} You arrive around <b>{fmt(P.cityAt)}</b>.</p>
          <MapLink url={out[2]} label={out[3]} />
        </li>
        <Zone icon="pin" label="In Amsterdam" city />
        <li>
          <Mark icon="pin" t={P.cityAt} d={P.city} city />
          <div className="step-h"><h4>In the city</h4><span className="when">{fmt(P.cityAt)} to {fmt(P.leaveBy)} · {dur(P.city)}</span></div>
          {/* a small timeline of its own: the walk on the line, each stop branching off at its time */}
          <div className="acts subtl">
            {P.acts.map((a, i) => {
              const from = froms[i];
              const why = s.server?.reasons[a.id] ?? reasonFor(a, s.interests);
              return (
                <Fragment key={a.id}>
                <p className="walk-leg"><span className="wl-ic"><Icon name="walk" /></span><time>{fmt(a.walkAt)}</time><span><b>{a.walk} min walk</b> from {i === 0 ? T.start.replace(' Amsterdam', '') : P.acts[i - 1].short}</span></p>
                <div className="stop-at"><time>{fmt(a.at)}</time><span>to {fmt(a.end)}</span></div>
                <article className="act">
                  <div className="act-top">
                    <span className="act-ic" title={actCat(a, s.interests)[1]}><Icon name={actCat(a, s.interests)[2]} /></span>
                    <div className="act-ttl">
                      <div className="act-h"><h5>{a.name}</h5></div>
                      <span className="act-kind">{why && why !== a.kind ? why : a.kind}</span>
                      <div className="chips">
                        <span className="chip-s" title="Cost"><Icon name="coins" />{costOf(a, s)}</span>
                        {s.access ? <span className="chip-s"><Icon name="check" />Step-free</span> : null}
                      </div>
                    </div>
                  </div>
                  <div className="stay-time">
                    <span><Icon name="clock" />Time there</span>
                    <div className="pm">
                      <button aria-label={`${a.name}: 5 min less`} disabled={a.need <= 5} onClick={() => adj(`act_${a.id}`, -5)}>&minus;</button>
                      <b>{dur(a.need)}</b>
                      <button aria-label={`${a.name}: 5 min more`} onClick={() => adj(`act_${a.id}`, 5)}>+</button>
                    </div>
                  </div>
                  <details className="act-more">
                    <summary>What is it and why go?</summary>
                    {a.about ? <p>{a.about}</p> : null}
                    <p className="tip"><b>Insider tip</b>{a.tip}</p>
                  </details>
                  {a.book ? <BookLink s={s} b={a.book} id={a.id} /> : null}
                  <div className="act-f">
                    <MapLink url={gd(from, a.q ?? a.name, 'walking')} />
                    <button className="btn small ghost" onClick={() => open({ kind: 'swap', id: a.id })}><Icon name="swap" />Swap</button>
                  </div>
                </article>
                </Fragment>
              );
            })}
          </div>
          {P.over > 0 ? <p className="overmsg">Your stops run {P.over} min past {fmt(P.leaveBy)}. Shorten or swap a stop.</p> : null}
        </li>
        <li>
          <Mark icon="back" t={P.leaveBy} d={P.arr - P.leaveBy} city />
          <div className="step-h"><h4>Head back</h4><span className="when">leave by {fmt(P.leaveBy)}</span></div>
          <p>Leave {last ? last.short : 'your last stop'} by <b>{fmt(P.leaveBy)}</b>. {backTxt}</p>
          <MapLink url={m === 'taxi' ? gd(last?.q ?? 'Dam Square Amsterdam', 'Schiphol Airport', 'driving') : gd(last?.q ?? 'Dam Square Amsterdam', T.hub, 'walking')} />
        </li>
        <Zone icon="plane" label="Back at Schiphol" />
        <li>
          <Mark icon="shield" t={P.backBy} d={P.gateAt - P.backBy} />
          <div className="step-h"><h4>{P.locker ? 'Bag, security, passport, gate' : 'Security, passport, gate'}</h4><span className="when">from {fmt(P.backBy)}</span></div>
          <dl className="mini">
            {P.locker ? <div><time>{fmt(P.backBy)}</time><dt>Collect your bag</dt><dd>{dur(d.bag)}</dd></div> : null}
            <div><time>{fmt(P.backBy + d.bag)}</time><dt>Security{P.peak ? ' (peak hour)' : ''}</dt><dd>{dur(d.security)}</dd></div>
            <div><time>{fmt(P.backBy + d.bag + d.security)}</time><dt>Passport control</dt><dd>{dur(d.passBack)}</dd></div>
            <div><time>{fmt(P.gateAt - d.walkGate)}</time><dt>Walk to {gateTxt}</dt><dd>{dur(d.walkGate)}</dd></div>
            <div className="fin"><time>{fmt(b.min)}</time><dt>Boarding</dt><dd>{s.buffer} min early</dd></div>
          </dl>
        </li>
      </ol>
      <p className="disc">Times are estimates. Always follow airport screens and staff instructions.</p>
      <div className="aside rather"><Icon name="laptop" />
        <div><b>Would you rather stay inside the airport?</b><span>Work, eat and rest close to {gateTxt}, no {m} needed.</span><br />
          <button className="link" onClick={() => { set({ mode: 'stay', stayChips: s.stayChips.length ? s.stayChips : ['quiet', 'power', 'food'], server: null }); }}>Plan a stay at the airport instead</button>
        </div>
      </div>
      <Saved {...ctx} />
    </>
  );
}

const gate = (s: State) => (gateLabel(s) === 'your gate' ? '' : gateLabel(s));

function SwapSheet({ s, set, id, close }: Ctx & { id: string; close: () => void }) {
  const P = computePlan(s);
  const cur = P.acts.find((a) => a.id === id);
  if (!cur) return null;
  const inPlan = P.acts.map((a) => a.id);
  const score = (a: Activity) => a.tags.filter((t) => s.interests.includes(t)).length;
  const alts = ACTIVITIES.filter((a) => allowedActivity(a, !!s.access) && !inPlan.includes(a.id))
    .map((a) => {
      const delta = a.walk + a.need - (cur.walk + cur.need);
      const spare = -(P.over + delta);
      return { a, spare, fits: spare >= 0 };
    })
    .sort((x, y) => Number(y.fits) - Number(x.fits) || score(y.a) - score(x.a));
  // a swap keeps pointing at the stop the ranking originally picked, so later swaps chain correctly
  const original = Object.entries(s.swaps).find(([, v]) => v === id)?.[0] ?? id;
  return (
    <Sheet title={`Swap ${cur.name}`} onClose={close}>
      <p className="hint">Same time slot, your head-back time stays {fmt(P.leaveBy)}.</p>
      <div className="swaps">
        {alts.length ? alts.map((x) => (
          <button key={x.a.id} className="swap-opt" disabled={!x.fits}
            onClick={() => { set({ swaps: { ...s.swaps, [original]: x.a.id } }); logEvent(s, 'swap', id); close(); }}>
            <span><b>{x.a.name}</b><small>{dur(x.a.need)} · {x.a.walk} min walk · {costOf(x.a, s)}</small></span>
            <em>{x.fits ? (x.spare ? `Fits · ${x.spare} min spare` : 'Fits exactly') : `Too long by ${-x.spare} min`}</em>
          </button>
        )) : <p className="hint">No other stops fit your filters.</p>}
      </div>
      <button className="btn ghost" onClick={close}>Keep {cur.short}</button>
    </Sheet>
  );
}

/* ---------- stay ---------- */

function Stay(ctx: Ctx & Open) {
  const { s, open } = ctx;
  const P = computePlan(s);
  const { sp, food: fd, coffee: cf, wantCoffee, wantFood } = stayPicks(s);
  const t = stayTimes(s);
  const toGate = s.access ? 'To meeting point' : gate(s) ? `To gate ${gate(s)}` : 'To your gate';
  const foodCard = (f: Food, k: 'food' | 'coffee') => (
    <article className="pcard">
      <header><div><h4>{f.name}</h4><span className="where">{f.where} · {f.kind}</span></div>{f.hours ? <span className="price">{f.hours === '24/7' ? 'Open 24/7' : f.hours.replace('-', ' to ')}</span> : null}</header>
      <ul className="facts">
        <li><Icon name="clock" /><span>Wait</span><b>about {f.wait} min</b></li>
        <li><Icon name="walk" /><span>{toGate}</span><b>about {walkFor(s, f.area)} min walk</b></li>
      </ul>
      {f.tip ? <p className="tip"><b>Tip</b>{f.tip}</p> : null}
      {passOf(f) ? <div className="pass-row"><Icon name="qr" /><div><b>{passOf(f)}% off with your GateAway pass</b><span>Example deal (prototype)</span></div><button className="btn small secondary" onClick={() => open({ kind: 'pass', food: f })}>Show pass</button></div> : null}
      <div className="leave"><span>Order by</span><b>{fmt(t.orderBy(f))}</b></div>
      <div className="act-f"><button className="btn small ghost" onClick={() => open({ kind: 'stay', k })}><Icon name="swap" />Swap</button></div>
    </article>
  );
  const b = boarding(s)!;
  return (
    <>
      <Head title="Your stay plan" sub="Work, eat and walk to the gate on time." />
      <section className="verdict safe">
        <span className="v-tag">SAFE</span>
        <div className="v-main">
          <b>Boarding {fmt(b.min)}{b.estimated ? ' (estimated)' : ''} at {gate(s) ? `gate ${gate(s)}` : 'your gate'}</b>
          <span className="v-anchor">You&apos;ll be there {s.buffer} min early · <button className="link" onClick={() => open({ kind: 'buffer' })}>change</button></span>
        </div>
      </section>
      {s.access ? (
        <>
          <h3 className="sec"><Icon name="access" />Assistance</h3>
          <article className="pcard assist">
            <header><div><h4>Assistance meeting point</h4><span className="where">At the assistance call point next to passport control</span></div><span className="price">Free</span></header>
            <p className="tip">Press the call button or tell staff your flight. They take you through passport control and to your gate.</p>
            <div className="leave"><span>Be at the meeting point by</span><b>{fmt(t.assistMeet)}</b></div>
          </article>
          <AssistNote />
        </>
      ) : null}
      {sp ? (
        <>
          <h3 className="sec"><Icon name="laptop" />Place to work or rest</h3>
          <div className="cards">
            <article className="pcard">
              <header><div><h4>{sp.name}</h4><span className="where">{sp.where}</span></div><span className="price">{sp.price}</span></header>
              <ul className="facts">
                <li><Icon name="quiet" /><span>Quiet</span><b><Dots n={sp.quiet} /></b></li>
                <li><Icon name="wifi" /><span>Wi-Fi</span><b>{sp.wifi}</b></li>
                {sp.power ? <li><Icon name="plug" /><span>Power</span><b>{sp.power}</b></li> : null}
                {sp.calls ? <li><Icon name="phone" /><span>Calls</span><b>{sp.calls}</b></li> : null}
                {sp.hours ? <li><Icon name="clock" /><span>Open</span><b>{sp.hours === '24/7' ? '24/7' : sp.hours.replace('-', ' to ')}</b></li> : null}
                <li><Icon name="walk" /><span>{toGate}</span><b>about {walkFor(s, sp.area)} min walk</b></li>
              </ul>
              {sp.note ? <p className="tip"><b>Good to know</b>{sp.note}</p> : null}
              {sp.book ? <BookLink s={s} b={sp.book} id={sp.id} /> : null}
              <div className="leave"><span>Leave this spot by</span><b>{fmt(t.spaceLeave(sp))}</b></div>
              <div className="act-f"><button className="btn small ghost" onClick={() => open({ kind: 'stay', k: 'space' })}><Icon name="swap" />Swap</button></div>
            </article>
          </div>
        </>
      ) : null}
      {wantFood && fd ? (<><h3 className="sec"><Icon name="fork" />Food <small>Order times include 20 min to eat</small></h3><div className="cards">{foodCard(fd, 'food')}</div></>) : null}
      {wantCoffee && cf ? (<><h3 className="sec"><Icon name="cup" />Café <small>Coffee, tea and other drinks</small></h3><div className="cards">{foodCard(cf, 'coffee')}</div></>) : null}
      {P.v0 === 'SAFE' ? (
        <div className="aside"><Icon name="route" />
          <div><b>You&apos;d also have had time to explore the city.</b><span>{dur(P.city)} in Amsterdam, back at Schiphol by {fmt(P.backBy)}.</span><br />
            <button className="link" onClick={() => ctx.set({ mode: 'explore', interests: s.interests.length ? s.interests : ['food', 'cafe'], budget: s.budget ?? 'mid', transport: s.transport ?? 'train', server: null })}>See the city plan</button>
          </div>
        </div>
      ) : null}
      <Saved {...ctx} />
    </>
  );
}

function StaySwapSheet({ s, set, k, close }: Ctx & { k: 'space' | 'food' | 'coffee'; close: () => void }) {
  const t = stayTimes(s);
  const space = k === 'space';
  const { spaces, foods, coffees } = stayPicks(s);
  const list: (Space | Food)[] = space ? spaces : k === 'coffee' ? coffees : foods;
  const cur = (space ? s.space : k === 'coffee' ? s.coffee : s.food) ?? list[0]?.id;
  const sub = (x: Space | Food) => ('wifi' in x ? `${x.where} · ${x.price} · about ${walkFor(s, x.area)} min to the gate` : `${x.where} · ${x.kind} · about ${x.wait} min wait`);
  const when = (x: Space | Food) => ('wifi' in x ? `Leave by ${fmt(t.spaceLeave(x))}` : `Order by ${fmt(t.orderBy(x))}`);
  return (
    <Sheet title={space ? 'Choose a place to work or rest' : k === 'coffee' ? 'Choose a café' : 'Choose where to eat'} onClose={close}>
      <p className="hint">{space ? 'Best match for your choices first.' : 'Open when you need them, closest to your gate first.'} Your gate time stays the same.</p>
      <div className="swaps">
        {list.map((x) => (
          <button key={x.id} className="swap-opt" aria-pressed={x.id === cur} onClick={() => { set({ [k]: x.id }); close(); }}>
            <span><b>{x.name}</b><small>{sub(x)}</small></span>
            <em>{x.id === cur ? <><Icon name="check" />Planned</> : when(x)}</em>
          </button>
        ))}
      </div>
      <button className="btn ghost" onClick={close}>Keep {list.find((x) => x.id === cur)?.name ?? 'this'}</button>
    </Sheet>
  );
}
