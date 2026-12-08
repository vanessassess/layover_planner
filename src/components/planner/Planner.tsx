'use client';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { amsToday, fmt } from '@/lib/time';
import { boarding, computePlan, flightLabel, flightsReady, gateLabel, initialState, NAMES, ORDER, reducer, type Screen, type State } from './state';
import { BoardTile, Icon } from './ui';
import { Welcome } from './screens/Welcome';
import { FlightScreen } from './screens/Flight';
import { About } from './screens/About';
import { Choose } from './screens/Choose';
import { Prefs } from './screens/Prefs';
import { Results } from './screens/Results';
import { Live } from './screens/Live';

export type Ctx = {
  s: State;
  set: (patch: Partial<State>) => void;
  go: (screen: Screen) => void;
  addReasons: (reasons: Record<string, string>) => void;
};

const STORAGE_KEY = 'gateaway_planner_v1';

export function Planner() {
  // the date is filled in on the client: the page is prerendered, so "today" must not be read at build time
  const [s, dispatch] = useReducer(reducer, undefined, () => initialState(''));
  const mainRef = useRef<HTMLElement>(null);
  const set = useCallback((patch: Partial<State>) => dispatch({ type: 'set', patch }), []);

  // keep the plan across reloads in this tab (a phone locks, the browser drops the page ...)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      dispatch({ type: 'set', patch: { date: amsToday(), ...(saved ? JSON.parse(saved) : {}) } });
    } catch {
      dispatch({ type: 'set', patch: { date: amsToday() } });
    }
  }, []);
  // never write the untouched initial state, or it would overwrite the saved plan before it is restored
  const initial = useRef(s);
  useEffect(() => {
    if (s !== initial.current) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }, [s]);

  const go = useCallback(
    (screen: Screen) => {
      set({ screen });
      window.scrollTo({ top: 0 });
      mainRef.current?.focus({ preventScroll: true });
    },
    [set],
  );

  const addReasons = useCallback((reasons: Record<string, string>) => dispatch({ type: 'reasons', reasons }), []);
  const ctx: Ctx = { s, set, go, addReasons };
  const i = ORDER.indexOf(s.screen);
  const Screen = { welcome: Welcome, flight: FlightScreen, about: About, choose: Choose, prefs: Prefs, results: Results, live: Live }[s.screen];

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="brand">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="10" fill="#2B4AB5" />
              <path d="M20.25 8.64A8.5 8.5 0 1 0 24.5 16" fill="none" stroke="#FBF6E8" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M21.6 18.4l2.9-3 2.8 3" fill="none" stroke="#FBF6E8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16 11.5V16l3 2" fill="none" stroke="#FBF6E8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>
              Gate<i>Away</i>
            </span>
          </div>
          {i > 0 ? (
            <button className="gear" onClick={() => dispatch({ type: 'reset', today: amsToday() })} aria-label="Start over">
              <Icon name="refresh" />
              <span>Start over</span>
            </button>
          ) : null}
        </div>
      </header>
      <div className="shell">
        <aside className="rail" aria-label="Progress">
          <Rail s={s} />
        </aside>
        <main ref={mainRef} tabIndex={-1}>
          <div className="screen" key={s.screen}>
            <div className="nav">
              <button className={`back ${i === 0 ? 'hide' : ''}`} onClick={() => go(ORDER[Math.max(0, i - 1)])} aria-label="Back">
                <Icon name="back" />
                Back
              </button>
              <div className="prog" aria-label={`Step ${i + 1} of ${ORDER.length}`}>
                <div className="bar">
                  <i style={{ width: `${(((i + 1) / ORDER.length) * 100).toFixed(1)}%` }} />
                </div>
                <span>
                  Step {i + 1} of {ORDER.length} · {NAMES[i]}
                </span>
              </div>
            </div>
            <Screen {...ctx} />
          </div>
        </main>
      </div>
    </>
  );
}

function Rail({ s }: { s: State }) {
  const i = ORDER.indexOf(s.screen);
  const b = boarding(s);
  let anchor = null;
  if (i >= 2 && b && flightsReady(s)) {
    const P = computePlan(s);
    const showBack = s.mode === 'explore' && (P.v0 === 'SAFE' || P.v0 === 'MARGINAL') && i >= 4;
    anchor = (
      <div className="anchor-card">
        <span>
          Boarding · {flightLabel(s)} · {gateLabel(s)}
        </span>
        <BoardTile time={fmt(b.min)} estimated={b.estimated} />
        <small>You&apos;ll be there {s.buffer} min early</small>
        {showBack ? <small>Back at Schiphol by {fmt(P.backBy)}</small> : null}
      </div>
    );
  }
  return (
    <>
      <nav className="steps">
        {NAMES.map((n, k) => (
          <div key={n} className={`st ${k < i ? 'done' : k === i ? 'cur' : ''}`}>
            <span className="n">{k < i ? <Icon name="check" /> : k + 1}</span>
            {n}
          </div>
        ))}
      </nav>
      {anchor}
    </>
  );
}
