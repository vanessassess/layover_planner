/* Password check for the admin area (/admin and /api/admin). HTTP Basic auth over HTTPS: the browser asks once and
   remembers it for the session. Any user name works; the password is ADMIN_PASSWORD. Without it the area is off. */
import { timingSafeEqual } from 'node:crypto';

export const adminEnabled = () => (process.env.ADMIN_PASSWORD ?? '').length >= 12;

export function isAdmin(authorization: string | null | undefined): boolean {
  const expected = process.env.ADMIN_PASSWORD ?? '';
  if (expected.length < 12 || !authorization?.startsWith('Basic ')) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const given = decoded.slice(decoded.indexOf(':') + 1);
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  // compare in constant time, so the response time does not leak how much of the password was right
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unauthorized = () =>
  new Response('Sign in to see GateAway insights.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="GateAway admin", charset="UTF-8"' } });
