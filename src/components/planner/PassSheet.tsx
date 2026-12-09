'use client';
import { useEffect, useState } from 'react';
import type { Food } from '@/data/catalog';
import { passOf } from './stay';
import { Sheet } from './ui';

type Pass = { url: string; code: string; svg: string; venue: string; pct: number; boarding: string; day: string; expired: boolean };

/** the traveller's GateAway pass for one venue: a QR staff scan at the till */
export function PassSheet({ planId, food, close }: { planId: string | null; food: Food; close: () => void }) {
  const [p, setP] = useState<Pass | 'loading' | 'error' | 'unsaved'>(planId ? 'loading' : 'unsaved');
  useEffect(() => {
    if (!planId) return;
    let live = true;
    fetch(`/api/plans/${planId}/pass?item=${encodeURIComponent(food.id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Pass) => live && setP(j))
      .catch(() => live && setP('error'));
    return () => { live = false; };
  }, [planId, food.id]);

  return (
    <Sheet title={`${passOf(food)}% off at ${food.name}`} onClose={close}>
      <p className="hint">Show this at the till. Staff scan it with their phone camera and give you the discount.</p>
      {typeof p === 'object' ? (
        <div className="pass-qr">
          {/* the SVG is made on our server from our own URL, not from user input */}
          <div className="qr" dangerouslySetInnerHTML={{ __html: p.svg }} />
          <b>{p.code}</b>
          <span>{p.expired ? 'This pass has run out' : `Valid ${p.day === 'today' ? 'today' : `on ${p.day}`} until boarding at ${p.boarding}`}</span>
        </div>
      ) : (
        <p className="pass-wait">{p === 'loading' ? 'Making your pass…' : p === 'unsaved' ? 'Your pass is ready once your plan is saved. Check your connection and open this plan again.' : 'The pass is not available right now. Try again in a moment.'}</p>
      )}
      <p className="proto-note"><b>Prototype:</b> this is an example deal. {food.name} has not agreed to it yet, so staff may not give the discount.</p>
      <p className="disc">Works once at this venue. GateAway counts each use, so partners know the visit came through us.</p>
      <button className="btn primary" onClick={close}>Done</button>
    </Sheet>
  );
}
