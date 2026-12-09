import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { FB_FOLLOW, FB_PMF, FB_STEPS, FB_TIMES } from '@/components/planner/feedback';
import { isAdmin } from '@/lib/admin/auth';
import { BUCKETS, summarize, type ItemLine, type ModeFeedback, type Summary } from '@/lib/admin/insights';
import { load } from '@/lib/admin/load';
import { dbConfigured } from '@/lib/db';
import './admin.css';

export const metadata: Metadata = { title: 'GateAway insights', robots: { index: false, follow: false } };

export default function AdminPage() {
  return (
    <main className="admin">
      <header className="a-head">
        <h1>GateAway insights</h1>
        <nav aria-label="Downloads">
          <span>Download CSV:</span>
          <a href="/api/admin/export?table=feedback">Feedback</a>
          <a href="/api/admin/export?table=plans">Plans</a>
          <a href="/api/admin/export?table=events">Live events</a>
        </nav>
      </header>
      <Suspense fallback={<p className="a-note">Loading…</p>}>
        <Insights />
      </Suspense>
    </main>
  );
}

async function Insights() {
  // the proxy already asked for the password; check again here so the page never relies on it alone
  if (!isAdmin((await headers()).get('authorization'))) notFound();
  if (!dbConfigured()) return <p className="a-note">No database configured.</p>;
  const S = summarize(await load());
  const at = new Date().toLocaleString('en-GB', { timeZone: 'Europe/Amsterdam', dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <p className="a-note">As of {at} (Amsterdam). Anonymous: plans are identified only by their plan ID.</p>
      <Overview S={S} />
      <section>
        <h2>Who plans what</h2>
        <div className="a-grid">
          <Bars title="Mode" data={S.plans.byMode} order={['explore', 'stay']} labels={{ explore: 'City trip', stay: 'Stay at the airport' }} total={S.plans.total} />
          <Bars title="Verdict" data={S.plans.byVerdict} order={['SAFE', 'MARGINAL', 'UNSAFE', 'BLOCKED']} total={S.plans.total} />
          <Bars title="Layover length" data={S.plans.byLayover} order={BUCKETS} total={S.plans.total} />
        </div>
      </section>
      <section>
        <h2>How was your layover?</h2>
        <p className="a-note">{S.feedback.total} answers. Each bar shows how many people gave that answer, and their share of everyone who answered the question.</p>
        <div className="a-grid two">
          <FeedbackBlock title="City trip" m={S.feedback.byMode.explore} mode="explore" />
          <FeedbackBlock title="Stay at the airport" m={S.feedback.byMode.stay} mode="stay" />
        </div>
      </section>
      <Comments S={S} />
      <Places items={S.items} />
      <section>
        <h2>During the layover</h2>
        <div className="a-grid">
          <Bars title="What people did in live mode" data={S.events} order={['extend', 'skip', 'swap', 'missed_ride', 'booking_click', 'pass_redeemed', 'arrived_gate', 'flight_change']}
            labels={{ extend: 'Stayed longer at a stop', skip: 'Skipped a stop', swap: 'Swapped a stop (on the plan)', missed_ride: 'Missed a train or bus', booking_click: 'Opened a booking link', pass_redeemed: 'Used a GateAway pass', arrived_gate: 'Reached the gate', flight_change: 'Flight changed' }} />
          <Bars title="Flight changes seen" data={S.flightChanges} order={['delay', 'earlier', 'gate', 'cancelled']}
            labels={{ delay: 'Delay', earlier: 'Earlier boarding', gate: 'Gate change', cancelled: 'Cancelled' }} />
        </div>
      </section>
      <Contacts S={S} />
    </>
  );
}

/* ---------- pieces ---------- */

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : '–');

function Overview({ S }: { S: Summary }) {
  const f = S.funnel;
  const pmf = S.feedback.all.pmfVery;
  const tiles: [string, string, string][] = [
    ['Plans', String(S.plans.total), `${S.plans.lastWeek} in the last 7 days`],
    ['Used live mode', String(f.live), `${pct(f.live, f.plans)} of plans`],
    ['Reached the gate', String(f.atGate), `${pct(f.atGate, f.plans)} of plans, as reported`],
    ['Gave feedback', String(S.feedback.total), `${pct(f.feedback, f.plans)} of plans`],
    ['"Very disappointed" without GateAway', pmf == null ? '–' : `${Math.round(pmf * 100)} %`, '40 % is the usual product/market-fit mark'],
  ];
  return (
    <section className="a-tiles" aria-label="Overview">
      {tiles.map(([k, v, sub]) => (
        <div key={k} className="a-tile"><span>{k}</span><b>{v}</b><small>{sub}</small></div>
      ))}
    </section>
  );
}

/** one-series horizontal bars, value and share written next to each bar */
function Bars({ title, data, order, labels = {}, total }: { title: string; data: Record<string, number>; order?: readonly string[]; labels?: Record<string, string>; total?: number }) {
  const keys = [...(order ?? []).filter((k) => k in data), ...Object.keys(data).filter((k) => !order?.includes(k)).sort((a, b) => data[b] - data[a])];
  const sum = total ?? keys.reduce((a, k) => a + data[k], 0);
  const max = Math.max(1, ...keys.map((k) => data[k]));
  return (
    <figure className="a-bars">
      <figcaption>{title}</figcaption>
      {keys.length ? (
        <table>
          <tbody>
            {keys.map((k) => (
              <tr key={k} title={`${labels[k] ?? k}: ${data[k]} (${pct(data[k], sum)})`}>
                <th scope="row">{labels[k] ?? k}</th>
                <td className="bar"><i style={{ width: `${(data[k] / max) * 100}%` }} /></td>
                <td className="num">{data[k]}</td>
                <td className="num soft">{pct(data[k], sum)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="a-empty">No data yet</p>
      )}
    </figure>
  );
}

function FeedbackBlock({ title, m, mode }: { title: string; m: ModeFeedback; mode: 'explore' | 'stay' }) {
  const L = (xs: readonly (readonly [string, string])[]) => Object.fromEntries(xs.map(([k, v]) => [k, v]));
  const steps = L(FB_STEPS[mode]);
  return (
    <div className="a-card">
      <h3>{title} <small>{m.n} answers</small></h3>
      <p className="a-big">
        Confidence {m.confidence.avg == null ? '–' : m.confidence.avg.toFixed(1)} <small>out of 5 (1 very stressed, 5 totally calm)</small>
      </p>
      <Bars title="Confidence" data={m.confidence.dist} order={['1', '2', '3', '4', '5']} />
      <Bars title="Were our time estimates right?" data={m.times} order={FB_TIMES.map(([k]) => k)} labels={L(FB_TIMES)} />
      <Bars title="Steps that were too tight" data={m.stepsOff.tight} labels={steps} />
      <Bars title="Steps that were too generous" data={m.stepsOff.loose} labels={steps} />
      <Bars title={mode === 'stay' ? 'Did the places fit?' : 'Did they follow the plan?'} data={m.followed} order={FB_FOLLOW[mode].map(([k]) => k)} labels={L(FB_FOLLOW[mode])} />
      <Bars title="How would you feel without GateAway?" data={m.pmf} order={FB_PMF.map(([k]) => k)} labels={L(FB_PMF)} />
    </div>
  );
}

const day = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short' });

function Comments({ S }: { S: Summary }) {
  return (
    <section>
      <h2>What we should improve <small>latest {S.comments.length}</small></h2>
      {S.comments.length ? (
        <ul className="a-comments">
          {S.comments.map((c, i) => (
            <li key={i}>
              <q>{c.text}</q>
              <span>{day(c.at)} · {c.mode === 'explore' ? 'city trip' : c.mode === 'stay' ? 'stay' : 'unknown'}{c.verdict ? ` · ${c.verdict}` : ''}{c.confidence ? ` · confidence ${c.confidence}` : ''}{c.planId ? ` · ${c.planId}` : ''}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="a-empty">No comments yet</p>
      )}
    </section>
  );
}

function Places({ items }: { items: ItemLine[] }) {
  return (
    <section>
      <h2>Stops and places</h2>
      <p className="a-note">Planned: how often it was in a saved plan. The other columns count what travellers did with it. Swaps happen on the plan, the rest during the layover. Pass uses are the discounts staff confirmed after scanning a pass: the count a partner pays commission on.</p>
      {items.length ? (
        <div className="a-scroll">
          <table className="a-table">
            <thead><tr><th scope="col">Stop or place</th><th scope="col">Planned</th><th scope="col">Stayed longer</th><th scope="col">Skipped</th><th scope="col">Swapped</th><th scope="col">Booking clicks</th><th scope="col">Pass uses</th></tr></thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id}>
                  <th scope="row">{x.name}</th>
                  <td>{x.shown}</td><td>{x.extend}</td><td>{x.skip}</td><td>{x.swap}</td><td>{x.booking}</td><td>{x.pass}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="a-empty">No plans yet</p>
      )}
    </section>
  );
}

function Contacts({ S }: { S: Summary }) {
  return (
    <section>
      <h2>Happy to chat <small>{S.contacts.length}</small></h2>
      <p className="a-note">These travellers ticked &quot;You can contact me for a 15-min chat&quot;. Use the email only for that.</p>
      {S.contacts.length ? (
        <div className="a-scroll">
          <table className="a-table">
            <thead><tr><th scope="col">Date</th><th scope="col">Email</th><th scope="col">Mode</th><th scope="col">Without GateAway</th><th scope="col">Plan</th></tr></thead>
            <tbody>
              {S.contacts.map((c, i) => (
                <tr key={i}><td>{day(c.at)}</td><td><a href={`mailto:${c.email}`}>{c.email}</a></td><td>{c.mode}</td><td>{FB_PMF.find(([k]) => k === c.pmf)?.[1] ?? '–'}</td><td>{c.planId ?? '–'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="a-empty">Nobody yet</p>
      )}
    </section>
  );
}
