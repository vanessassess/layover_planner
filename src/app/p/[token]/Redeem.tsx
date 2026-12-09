'use client';
import { useState } from 'react';

/** staff tap this once they have given the discount; a second use of the same pass is refused */
export function Redeem({ token, usedAt }: { token: string; usedAt: string | null }) {
  const [st, setSt] = useState<{ k: 'idle' | 'sending' | 'error' } | { k: 'done'; at: string; already: boolean }>(usedAt ? { k: 'done', at: usedAt, already: true } : { k: 'idle' });
  if (st.k === 'done')
    return st.already
      ? <p className="pc-done again">The discount was already given at {st.at}. Please charge the normal price.</p>
      : <p className="pc-done">Discount given at {st.at}. Thank you!</p>;
  const go = async () => {
    setSt({ k: 'sending' });
    try {
      const r = await fetch('/api/pass/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: decodeURIComponent(token) }) });
      const j = await r.json();
      setSt(r.ok ? { k: 'done', at: j.at, already: j.already } : { k: 'error' });
    } catch {
      setSt({ k: 'error' });
    }
  };
  return (
    <>
      <button className="pc-btn" onClick={go} disabled={st.k === 'sending'}>{st.k === 'sending' ? 'Saving…' : 'Give discount'}</button>
      <p className="pc-note">{st.k === 'error' ? 'That did not work. Check the connection and try again.' : 'Tap once you have applied the discount at the till. Each pass works once.'}</p>
    </>
  );
}
