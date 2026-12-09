import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { dbConfigured } from '@/lib/db';
import { checkToken, dayLabel, hhmm, passCode, passVenue } from '@/lib/pass';
import { redeemedAt } from '@/lib/passStore';
import { Redeem } from './Redeem';
import './pass.css';

export const metadata: Metadata = { title: 'GateAway pass check', robots: { index: false, follow: false } };

/** what staff see when they scan a traveller's GateAway pass */
export default function PassCheck({ params }: PageProps<'/p/[token]'>) {
  return (
    <main className="pc">
      <p className="pc-brand">GateAway pass</p>
      <Suspense fallback={<p className="pc-note">Checking the pass…</p>}>
        <Status params={params} />
      </Suspense>
    </main>
  );
}

async function Status({ params }: { params: Promise<{ token: string }> }) {
  await connection(); // always check at the moment of the scan
  const { token } = await params;
  const c = checkToken(decodeURIComponent(token));
  const venue = c.itemId ? passVenue(c.itemId) : null;

  if (!c.ok || !venue) {
    const why = !c.ok && c.reason === 'expired' ? `This pass ran out at ${hhmm(c.expires!)} ${dayLabel(c.expires!)}. It is valid only on the day of the layover.`
      : !c.ok && c.reason === 'disabled' ? 'Passes cannot be checked right now. Please try again later.'
      : c.ok ? 'This venue has no GateAway deal at the moment.'
      : 'This code was not made by GateAway, or it was changed.';
    return (
      <section className="pc-card bad" aria-live="polite">
        <p className="pc-state"><span aria-hidden="true">✕</span> Not valid</p>
        <p>{why}</p>
        <p className="pc-note">Please charge the normal price.</p>
      </section>
    );
  }

  const used = dbConfigured() ? await redeemedAt(c.planId, c.itemId) : null;
  return (
    <>
    <section className={`pc-card ${used ? 'used' : 'ok'}`} aria-live="polite">
      <p className="pc-state"><span aria-hidden="true">{used ? '!' : '✓'}</span> {used ? 'Already used' : 'Valid pass'}</p>
      <p className="pc-deal"><b>{venue.pct}% off</b> at {venue.name}</p>
      <dl>
        <div><dt>Pass</dt><dd>{passCode(c.planId, c.itemId)}</dd></div>
        <div><dt>Valid until</dt><dd>{hhmm(c.expires)} {dayLabel(c.expires)}</dd></div>
      </dl>
      <Redeem token={token} usedAt={used ? hhmm(used) : null} />
    </section>
    <p className="pc-proto"><b>GateAway is a prototype.</b> This is an example deal that {venue.name} has not agreed to. You don&apos;t have to give the discount.</p>
    </>
  );
}
