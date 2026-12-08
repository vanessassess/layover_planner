import type { State } from './state';

/** log what the traveller did with the plan (extend, skip, swap, ...). Only for plans the server saved. */
export function logEvent(s: State, type: string, itemId?: string, payload?: Record<string, unknown>) {
  if (!s.server?.saved) return;
  fetch(`/api/plans/${s.server.id}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, itemId, payload }),
    keepalive: true, // a click may open a partner site, the request must survive that
  }).catch(() => {});
}
