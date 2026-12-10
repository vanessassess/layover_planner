'use client';
/* Live mode: the plan follows the real clock (Amsterdam time), checks the connecting flight every 2 minutes and
   ends with the feedback form once the traveller is at the gate. A preview mode moves the clock by hand, so the
   day can be tried out before the trip. */
import { useEffect, useRef, useState } from 'react';
import { amsDate, amsToday, dur, fmt, minutesFromDay } from '@/lib/time';
import type { Flight } from '@/lib/schiphol/client';
import type { Ctx } from '../Planner';
import { DONE_ART } from '../art';
import { FB_FOLLOW, FB_PMF, FB_STEPS, FB_TIMES } from '../feedback';
import { logEvent } from '../events';
import { PassSheet } from '../PassSheet';
import { ACTIVITIES, type Food } from '@/data/catalog';
import { currentStep, flightChanges, liveModel, phaseOf, type LiveModel } from '../live';
import { boarding, computePlan, flightLabel, INTERESTS, placeNames, flightsReady, gate, gateLabel, initialState, landingMin, type Live as LiveState, type State } from '../state';
import { Art, BoardTile, Head, Icon } from '../ui';

const TICK_MS = 15_000;
const POLL_MS = 120_000;

const gateTxt = (s: State) => (gate(s) ? `gate ${gate(s)}` : 'your gate');

export function Live(ctx: Ctx) {
  const { s, set, go } = ctx;
  const [clock, setClock] = useState(() => Date.now());
  const [pass, setPass] = useState<Food | null>(null);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const id = setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', tick); // a phone that wakes up shows the right time at once
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const checking = useFlightPolling(ctx);

  // preview only: the right arrow key (or a presenter clicker sending it) jumps to the next step, so the day can be
  // shown without reaching for the button at the top of the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      const next = document.querySelector<HTMLButtonElement>('[data-next-step]'); // only rendered in preview
      if (!next) return;
      e.preventDefault();
      next.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // preview only: after each jump, bring the step that is happening now into view (or the head-back alert, once it shows)
  const sim = !!s.live?.sim;
  const offset = s.live?.offset ?? 0;
  const back = !!s.live?.back;
  useEffect(() => {
    if (!sim) return;
    const target = document.querySelector('.count.red') ?? document.querySelector('.lsteps .lstep.cur');
    target?.scrollIntoView({ behavior: 'smooth', block: target.classList.contains('count') ? 'start' : 'center' });
  }, [sim, offset, back]);

  if (!s.live || !s.date || !flightsReady(s)) {
    return (
      <>
        <Head title="Live" sub="Start live mode from your plan." />
        <button className="btn primary" onClick={() => go('results')}>Back to my plan</button>
      </>
    );
  }

  const lv = s.live;
  const realNow = minutesFromDay(new Date(clock).toISOString(), s.date);
  const now = realNow + lv.offset;
  const L = liveModel(s, now);
  const phase = phaseOf(s, L, now);
  const b = boarding(s)!;
  const land = landingMin(s)!;
  const stay = s.mode === 'stay';
  const patch = (p: Partial<LiveState>) => set({ live: { ...lv, ...p } });

  if (phase === 'done') return <Done {...ctx} />;

  const before = now < land; // the layover has not started yet
  const showGate = !before && (phase === 'onway' || phase === 'red' || stay); // "I'm at my gate" once you're on the way back
  const cur = before ? -1 : currentStep(L, phase, now);
  const step = L.steps[cur];
  const left = L.target - now;
  const BT = fmt(b.min);

  /* ---------- actions ---------- */
  const withLive = (p: Partial<LiveState>) => ({ ...s, live: { ...lv, ...p } });
  const extend = (id: string) => {
    const extra = { ...lv.extra, [id]: (lv.extra[id] ?? 0) + 15 };
    const L2 = liveModel(withLive({ extra }), now);
    const end = actEnd(withLive({ extra }), id);
    const msg = `Head-back time stays ${fmt(L2.target)}. ` +
      (L2.dropped.length ? `We dropped ${L2.dropped.join(' and ')} so you don't have to rush.`
        : end > L2.target ? `Heads-up: this stop now runs ${end - L2.target} min past it. We still call you back at ${fmt(L2.target)}.`
        : 'You still have time for the rest of your plan.');
    patch({ extra, msg });
    logEvent(s, 'extend', id, { minutes: 15 });
  };
  const skip = (id: string) => {
    const skipped = [...lv.skipped, id];
    const L2 = liveModel(withLive({ skipped }), now);
    patch({ skipped, msg: `Skipped. Head-back time stays ${fmt(L2.target)}.${L2.steps.some((x) => x.act) ? '' : ' Enjoy the extra time, we tell you when to go.'}` });
    logEvent(s, 'skip', id);
  };
  const missed = () => {
    // in preview the clock jumps past the missed departure, in real life it already is
    patch({ missed: lv.missed + 1, back: true, msg: '', offset: lv.sim && now <= L.dep ? lv.offset + (L.dep + 1 - now) : lv.offset });
    logEvent(s, 'missed_ride', undefined, { mode: L.mode });
  };
  const taxi = () => patch({ taxiAt: now });
  const atGate = () => {
    patch({ done: true });
    window.scrollTo({ top: 0 });
    logEvent(s, 'arrived_gate', undefined, { minutesBeforeBoarding: b.min - now });
  };
  const preview = () => patch({ sim: true, offset: land - realNow, msg: '' });
  const jump = (n: number) => patch({ offset: lv.offset + n });
  const nextStep = () => {
    const n = [...L.steps.map((x) => x.t), L.gateArr].find((t) => t > now);
    if (n != null) jump(n - now);
  };
  const realTime = () => patch({ sim: false, offset: 0 });

  /* ---------- countdown ---------- */
  let bar = null;
  if (before) {
    bar = (
      <div className="count calm" role="status">
        <span className="c-k">Your layover starts when you land</span>
        <b className="c-big">{fmt(land)}</b>
        <span className="c-sub">{landDay(s, realNow, land)} · live mode follows the real clock from then</span>
      </div>
    );
  } else if (phase === 'calm' || phase === 'amber') {
    bar = (
      <div className={`count ${phase}`} role="timer">
        <span className="c-k">{stay ? 'Head to gate in' : 'Head back in'}</span>
        <b className="c-big">{dur(left)}</b>
        <span className="c-sub">Leave {L.lastName} by {fmt(L.target)}{stay ? '' : L.mode === 'taxi' ? ` · taxi at ${fmt(L.dep)}` : ` · ${fmt(L.dep)} ${L.mode}`}</span>
      </div>
    );
  } else if (phase === 'red') {
    bar = (
      <div className="count red" role="alert">
        <b className="c-big">{stay ? 'HEAD TO GATE NOW' : 'HEAD BACK NOW'}</b>
        <span className="c-sub">
          {stay ? `${gateLabel(s) === 'your gate' ? 'Your gate' : `Gate ${gateLabel(s)}`} is ${L.walk} min away. Boarding ${BT}.`
            : L.mode === 'taxi' ? `Be in your taxi by ${fmt(L.dep)}, in ${Math.max(0, L.dep - now)} min.`
            : `The ${fmt(L.dep)} ${L.mode} leaves ${L.mode === 'bus' ? 'Leidseplein' : 'Centraal'} in ${Math.max(0, L.dep - now)} min. Walk ${L.walk} min.`}
        </span>
        <button className="btn light" onClick={() => patch({ back: true })}>I&apos;m on my way</button>
      </div>
    );
  } else {
    bar = (
      <div className="count onway" role="status">
        <span className="c-k">On your way</span>
        <b className="c-big">{step?.title}</b>
        <span className="c-sub">Boarding {BT} at {gateLabel(s)} · in {dur(b.min - now)}</span>
      </div>
    );
  }

  /* ---------- quick actions ---------- */
  let quick = null;
  if (!before && !stay && step?.act && (phase === 'calm' || phase === 'amber')) {
    const id = step.act;
    quick = (
      <div className="quick">
        <span>Plans changed?</span>
        <button className="btn small ghost" onClick={() => extend(id)}><Icon name="clock" />Staying longer (+15 min)</button>
        <button className="btn small ghost" onClick={() => skip(id)}><Icon name="x" />Skip this stop</button>
      </div>
    );
  }
  if (!before && !stay && L.mode !== 'taxi' && (step?.ret || phase === 'red') && lv.taxiAt == null) {
    quick = (
      <div className="quick">
        <span>Something went wrong?</span>
        <button className="btn small ghost" onClick={missed}><Icon name={L.mode === 'bus' ? 'bus' : 'train'} />I missed my {L.mode}</button>
      </div>
    );
  }

  let note = lv.msg ? <div className="info live-msg" role="status"><Icon name="info" /><div>{lv.msg}</div></div> : null;
  if (!stay && (lv.missed || lv.taxiAt != null)) note = <MissedNote s={s} L={L} onTaxi={taxi} />;

  return (
    <>
      <Head title={stay ? 'Your stay, live' : 'Your city trip, live'} />
      <Alerts {...ctx} />
      {bar}
      {cur < 0 ? note : null}
      {before && !lv.sim ? (
        <div className="demo-strip">
          <span>Want to see how it works before you fly?</span>
          <button className="btn small inkb" onClick={preview}>Preview your day</button>
        </div>
      ) : null}
      {lv.sim ? (
        <div className="demo-strip">
          <span>Preview time <b>{fmt(now)}</b></span>
          <button className="btn small inkb" onClick={() => jump(15)}>Jump 15 min ahead</button>
          <button className="btn small ghost" data-next-step onClick={nextStep} aria-keyshortcuts="ArrowRight" title="Shortcut: right arrow key">Next step</button>
          <button className="btn small ghost" onClick={realTime}>Back to real time</button>
        </div>
      ) : null}
      <ol className="lsteps">
        {L.steps.map((x, i) => (
          <li key={i} className={`lstep ${i < cur ? 'past' : i === cur ? 'cur' : ''}`} aria-current={i === cur ? 'step' : undefined}>
            <time>{fmt(x.t)}</time>
            <span className={`lic${x.city ? ' city' : ''}`} aria-hidden="true"><Icon name={i < cur ? 'check' : stepIcon(x, s)} /></span>
            <div>
              <b>{x.title}</b>
              <span>{x.sub}</span>
              {i === cur ? (
                <div className="lstep-acts">
                  <a className={`btn small ${i === L.steps.length - 1 && showGate ? 'secondary' : 'primary'} dir`} href={x.link} target="_blank" rel="noopener"><Icon name="pin" />Directions</a>
                  {x.pass ? <button className="btn small secondary" onClick={() => setPass(x.pass!)}><Icon name="qr" />Show pass</button> : null}
                  {i === L.steps.length - 1 && showGate ? <button className="btn small primary" onClick={atGate}><Icon name="check" />I&apos;m at my gate</button> : null}
                </div>
              ) : null}
              {/* what can go wrong at this stop sits with the stop itself, not at the top of the page */}
              {i === cur ? <>{note}{quick}</> : null}
              {/* the walk to the gate is where you arrive, so "I'm at my gate" sits there */}
              {i === L.steps.length - 1 && showGate && i !== cur ? (
                <div className="lstep-acts"><button className="btn small primary" onClick={atGate}><Icon name="check" />I&apos;m at my gate</button></div>
              ) : null}
            </div>
          </li>
        ))}
        <li className="lstep end">
          <time>{fmt(L.gateArr)}</time>
          <span className="lic" aria-hidden="true"><Icon name="plane" /></span>
          <div><b>At {gateTxt(s)}</b><span>{Math.max(0, b.min - L.gateArr)} min early · boarding {BT}</span></div>
        </li>
      </ol>
      <FlightMini s={s} checking={checking} />
      <p className="disc">Times are estimates. Always follow airport screens and staff instructions.</p>
      {pass ? <PassSheet planId={s.server?.saved ? s.server.id : null} food={pass} close={() => setPass(null)} /> : null}
    </>
  );
}

/** when a stop ends, counting extensions and skipped stops */
function actEnd(s: State, id: string) {
  const P = computePlan(s);
  const lv = s.live!;
  let t = P.cityAt;
  for (const a of P.acts) {
    if (lv.skipped.includes(a.id)) continue;
    const e = t + a.walk + a.need + (lv.extra[a.id] ?? 0);
    if (a.id === id) return e;
    t = e;
  }
  return 0;
}

function landDay(s: State, realNow: number, land: number) {
  const days = Math.floor(land / 1440) - Math.floor(realNow / 1440);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  const d = new Date(Date.parse(s.date) + Math.floor(land / 1440) * 86_400_000);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/* ---------- flight status ---------- */

/** check the connecting flight every 2 minutes and log each change once */
function useFlightPolling({ s, set }: Ctx) {
  const latest = useRef(s);
  useEffect(() => {
    latest.current = s;
  });
  const [checking, setChecking] = useState(false);
  const name = s.manual ? null : s.departure.flight?.flightName ?? null;
  const active = !!s.live && !s.live.done;

  useEffect(() => {
    if (!name || !active) return;
    let stop = false;
    async function check() {
      const s0 = latest.current;
      const f = s0.departure.flight;
      if (!f || !s0.live) return;
      setChecking(true);
      try {
        const r = await fetch(`/api/flights?${new URLSearchParams({ flight: f.flightName, date: amsDate(f.scheduled), direction: 'D' })}`);
        if (!r.ok || stop) return;
        const j = (await r.json()) as { flights: Flight[] };
        const nf = j.flights.find((x) => x.flightName === f.flightName) ?? j.flights[0];
        const cur = latest.current;
        if (!nf || !cur.live) return;
        const departure = { ...cur.departure, flight: nf };
        const fresh = flightChanges({ ...cur, departure }).keys.filter((k) => !cur.live!.reported.includes(k));
        for (const k of fresh) logEvent(cur, 'flight_change', undefined, { change: k, flight: nf.flightName });
        set({ departure, live: { ...cur.live, lastChecked: Date.now(), reported: [...cur.live.reported, ...fresh] } });
      } catch {
        // offline: keep the last known status, the card shows when it was checked
      } finally {
        if (!stop) setChecking(false);
      }
    }
    const last = latest.current.live?.lastChecked ?? 0;
    const first = setTimeout(check, Math.max(0, last + POLL_MS - Date.now()));
    const id = setInterval(check, POLL_MS);
    const refresh = () => check();
    window.addEventListener('gateaway:refresh', refresh);
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(id);
      window.removeEventListener('gateaway:refresh', refresh);
    };
  }, [name, active, set]);

  return checking;
}

function Alerts({ s, set }: Ctx) {
  const lv = s.live!;
  const c = flightChanges(s);
  const base = lv.baseline.boarding;
  const flight = flightLabel(s);
  return (
    <>
      {c.cancelled ? (
        <div className="alert urgent" role="alert"><Icon name="bell" />
          <div><b>{flight} is cancelled.</b> Go to a transfer desk or check your airline&apos;s app for a new flight. This plan no longer applies.</div>
        </div>
      ) : null}
      {c.earlier ? (
        <div className="alert urgent" role="alert"><Icon name="bell" />
          <div><b>Boarding moved {c.earlier} min earlier, to {fmt(base! - c.earlier)}.</b> Every time in your plan is updated.</div>
        </div>
      ) : null}
      {c.gate ? (
        <div className="info" role="status"><Icon name="bell" />
          <div><b>Gate change: {flight} now leaves from {c.gate}.</b> {c.gate[0] === lv.baseline.gate?.[0] ? 'Same pier, walking time is about the same.' : 'Another pier: allow extra walking time.'}</div>
        </div>
      ) : null}
      {c.delay && base != null ? (
        <div className="info" role="status"><Icon name="info" />
          {lv.useDelay ? (
            <div>
              <b>Using {Math.max(0, c.delay - 15)} of the {c.delay} delay minutes.</b> You now plan with boarding at {fmt(boarding(s)!.min)}. We keep 15 min as reserve and alert you if the delay shrinks.<br />
              <button className="link" onClick={() => set({ live: { ...lv, useDelay: false } })}>Undo, plan with {fmt(base)}</button>
            </div>
          ) : (
            <div>
              <b>{flight} is delayed {c.delay} min.</b> We still plan with the original boarding time, {fmt(base)}, because delays can shrink.<br />
              {c.delay > 15 ? (
                <>
                  <button className="btn small primary" onClick={() => set({ live: { ...lv, useDelay: true } })}>Use {c.delay - 15} extra min</button>{' '}
                  <span className="soft-note">We keep 15 min as reserve.</span>
                </>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

function FlightMini({ s, checking }: { s: State; checking: boolean }) {
  const b = boarding(s)!;
  const c = flightChanges(s);
  const f = s.departure.flight;
  const warn = c.cancelled || !!c.earlier || !!c.gate || !!c.delay;
  const status = c.cancelled ? 'Cancelled' : c.earlier ? `Boarding ${c.earlier} min earlier` : c.delay ? `Delayed ${c.delay} min` : c.gate ? 'Gate changed' : 'On time';
  const last = s.live?.lastChecked;
  return (
    <article className="ticket mini-flight" aria-label="Next flight">
      <div className="mf-main">
        <div><span className="t-label">Boarding · {flightLabel(s)} · {gateLabel(s) === 'your gate' ? 'gate not set yet' : `gate ${gateLabel(s)}`}</span><BoardTile time={fmt(b.min)} estimated={b.estimated} /></div>
        {f ? <span className={`t-status ${warn ? 'del' : ''}`}>{status}</span> : null}
      </div>
      <div className="t-foot">
        {f ? (
          <>
            <span>{last ? `Last checked ${new Date(last).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' })}` : 'Checked every 2 minutes'}</span>
            <button className="link" disabled={checking} onClick={() => window.dispatchEvent(new Event('gateaway:refresh'))}>
              {checking ? <><span className="spin sm" /> Checking</> : <><Icon name="refresh" /> Refresh flight status</>}
            </button>
          </>
        ) : (
          <span>You typed in your times, so we can&apos;t follow this flight. Watch the airport screens.</span>
        )}
      </div>
    </article>
  );
}

function MissedNote({ s, L, onTaxi }: { s: State; L: LiveModel; onTaxi: () => void }) {
  const lv = s.live!;
  const e = L.early;
  if (e >= 15)
    return (
      <div className="verdict safe"><span className="v-tag">SAFE</span>
        <div className="v-main"><b>{lv.taxiAt != null ? 'Taxi in your plan' : `Next ${L.mode} ${fmt(L.dep)}, arrives ${fmt(L.arr)}`}</b>
          <span className="v-sub">You&apos;ll be at {gateTxt(s)} {e} min early instead of {s.buffer}. Your buffer covers it.</span></div>
      </div>
    );
  if (e >= 5)
    return (
      <div className="verdict marg"><span className="v-tag">MARGINAL</span>
        <div className="v-main"><b>Tight, but you make it</b><span className="v-sub">You&apos;ll be at {gateTxt(s)} {e} min early. Go straight through, no stops.</span></div>
      </div>
    );
  return (
    <div className="verdict unsafe"><span className="v-tag">UNSAFE</span>
      <div className="v-main"><b>{lv.taxiAt != null ? 'Even a taxi is tight' : `The next ${L.mode} is too late`}</b>
        <span className="v-sub">{lv.taxiAt != null ? 'Go straight to the gate and tell your airline you are on your way.' : 'Take a taxi now: about 25 min to Schiphol. Or ask your airline\'s transfer desk for help.'}</span>
        {lv.taxiAt == null ? <button className="btn small primary" onClick={onTaxi}>Switch to taxi</button> : null}
      </div>
    </div>
  );
}

/* ---------- at the gate: done card and feedback ---------- */

function Done(ctx: Ctx) {
  const { s, set } = ctx;
  const b = boarding(s)!;
  return (
    <>
      <Head title="Live" />
      <div className="done-card" role="status">
        <Art svg={DONE_ART} />
        <h2>You reached {gateTxt(s)}</h2>
        <p>Boarding <b>{fmt(b.min)}</b> · {flightLabel(s)}{s.departure.flight?.destinations.length ? ` to ${placeNames(s.departure.flight)}` : ''}</p>
        <p>Have a safe flight!</p>
      </div>
      <FeedbackForm {...ctx} />
      <div className="actions static" style={{ justifyContent: 'center' }}>
        {!s.live?.done ? null : (
          <button className="btn ghost" onClick={() => set({ live: { ...s.live!, done: false } })}>Back to my live plan</button>
        )}
        <button className={`btn ${s.fb.status === 'sent' ? 'primary' : 'ghost'}`} onClick={() => set(initialState(amsToday()))}>Plan another layover</button>
      </div>
    </>
  );
}


type FbKey = 'conf' | 'times' | 'follow' | 'pmf';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FeedbackForm({ s, set }: Ctx) {
  const f = s.fb;
  const stay = s.mode === 'stay';
  const fb = (p: Partial<State['fb']>) => set({ fb: { ...f, ...p } });

  if (f.status === 'sent')
    return (
      <section className="fb-card fb-done" aria-live="polite">
        <Icon name="check" />
        <div><b>Thank you, that helps a lot.</b><span>Every answer makes the next plan more accurate.{f.contact ? ' We may reach out for a short chat.' : ''}</span></div>
      </section>
    );

  const choice = (k: FbKey, opts: [string, string, string?][], cls = '') => (
    <div className={`fb-opts ${cls}`} role="group">
      {opts.map(([v, t, sub]) => (
        <button key={v} type="button" aria-pressed={f[k] === v} onClick={() => fb(k === 'times' && v === 'right' ? { times: v, steps: [] } : { [k]: v })}>
          <span>{t}</span>{sub ? <small>{sub}</small> : null}
        </button>
      ))}
    </div>
  );

  const emailOk = !f.contact || EMAIL.test(f.email.trim());
  const ready = !!f.conf && !!f.pmf && emailOk && f.status !== 'sending';

  async function send() {
    fb({ status: 'sending' });
    const lv = s.live;
    const P = computePlan(s);
    const body = {
      planId: s.server?.saved ? s.server.id : undefined,
      confidence: f.conf ?? undefined,
      times: f.times ?? undefined,
      stepsOff: f.steps,
      followedPlan: f.follow ?? undefined,
      pmf: f.pmf ?? undefined,
      improve: f.text.trim() || undefined,
      contactOk: f.contact,
      email: f.contact ? f.email.trim() : undefined,
      // the layover's context, so feedback can be analysed per segment
      context: {
        mode: s.mode, access: s.access, buffer: s.buffer, bags: s.bags, carry: s.carry, transport: s.transport, verdict: P.verdict,
        staysExtended: Object.keys(lv?.extra ?? {}).length, stopsSkipped: lv?.skipped.length ?? 0, missedRides: lv?.missed ?? 0,
        taxi: lv?.taxiAt != null, flightEvents: lv?.reported ?? [], preview: !!lv?.sim,
      },
    };
    try {
      const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      set({ fb: { ...f, status: r.ok ? 'sent' : 'error' } });
    } catch {
      set({ fb: { ...f, status: 'error' } });
    }
  }

  return (
    <section className="fb-card" aria-labelledby="fbh">
      <h3 id="fbh">How was your layover?</h3>
      <p className="hint">Your answers make the next plan more accurate.</p>
      <div className="fb-q"><span className="fb-l"><i>1</i>How confident did you feel about making your connection?</span>
        {choice('conf', [['1', '1', 'Very stressed'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5', 'Totally calm']], 'scale')}</div>
      <div className="fb-q"><span className="fb-l"><i>2</i>Were our time estimates right?</span>
        {choice('times', FB_TIMES)}
        {f.times && f.times !== 'right' ? (
          <>
            <span className="fb-sub">Which steps were off?</span>
            <div className="chips">
              {FB_STEPS[stay ? 'stay' : 'explore'].map(([v, t]) => (
                <button key={v} type="button" className="chip sm" aria-pressed={f.steps.includes(v)}
                  onClick={() => fb({ steps: f.steps.includes(v) ? f.steps.filter((x) => x !== v) : [...f.steps, v] })}>{t}</button>
              ))}
            </div>
          </>
        ) : null}
      </div>
      <div className="fb-q"><span className="fb-l"><i>3</i>{stay ? 'Did the places fit what you needed?' : 'Did you follow the plan?'}</span>
        {choice('follow', FB_FOLLOW[stay ? 'stay' : 'explore'].map(([v, t]) => [v, t] as [string, string]))}</div>
      <div className="fb-q"><span className="fb-l"><i>4</i>How would you feel if you could no longer use GateAway?</span>
        {choice('pmf', FB_PMF)}</div>
      <div className="fb-q"><label className="fb-l" htmlFor="fbText"><i>5</i>What is the one thing we should improve? <em>Optional</em></label>
        <textarea id="fbText" rows={3} maxLength={2000} value={f.text} placeholder="e.g. the train platform was hard to find, I wanted more food options"
          onChange={(e) => fb({ text: e.target.value })} /></div>
      <label className="check fb-contact">
        <input type="checkbox" checked={f.contact} onChange={(e) => fb({ contact: e.target.checked })} />
        <span>You can contact me for a 15-min chat about my layover</span>
      </label>
      {f.contact ? (
        <input type="email" value={f.email} placeholder="your@email.com" autoComplete="email" aria-label="Email" aria-invalid={!emailOk && f.email !== ''}
          onChange={(e) => fb({ email: e.target.value })} />
      ) : null}
      <button className="btn primary" onClick={send} disabled={!ready}>{f.status === 'sending' ? 'Sending…' : 'Send feedback'}</button>
      {f.conf && f.pmf && !emailOk ? <p className="hint">Enter a valid email, or untick the box.</p> : null}
      {f.status === 'error' ? <p className="hint" role="alert">Your feedback could not be sent right now. Please try again.</p> : null}
      <p className="disc">We store your answers with your plan ID, not your name. Your email is kept only if you tick the box, and only to arrange the chat.</p>
    </section>
  );
}

/** icon of a live step: a city stop shows its category (as on the plan), other steps bring their own */
function stepIcon(x: { icon?: string; act?: string }, s: State) {
  if (!x.act) return x.icon ?? 'pin';
  const a = ACTIVITIES.find((v) => v.id === x.act);
  const tag = a?.tags.find((t) => s.interests.includes(t)) ?? a?.tags[0];
  return INTERESTS.find(([id]) => id === tag)?.[2] ?? 'pin';
}
