/* The GateAway pass: a QR code a traveller shows at a partner venue. It opens /p/<token> on the staff member's phone,
   which says whether the pass is valid for that venue and lets staff mark the discount as given. Each use is stored
   as a `pass_redeemed` plan event: that is the count the partner pays commission on.

   The token is <plan id>.<venue id>.<expiry>.<signature>. The signature (HMAC-SHA256 with PASS_SECRET) means nobody
   can make a pass for another venue, plan or day by editing the link. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import qrcode from 'qrcode-generator';
import { passOf } from '@/components/planner/stay';
import { FOOD, type Food } from '@/data/catalog';

/** the pass stays valid this long after the planned boarding time, so a delayed flight doesn't void it */
export const GRACE_MIN = 120;

/** PASS_SECRET if set; otherwise a key derived one-way from a secret the deployment already has, so the pass works
    the same in every environment without another setting. Changing the secret it comes from voids passes already shown. */
function secret(): string | null {
  const own = process.env.PASS_SECRET ?? '';
  if (own.length >= 16) return own;
  const base = [process.env.CRON_SECRET, process.env.ADMIN_PASSWORD].find((x) => (x ?? '').length >= 12);
  if (base) return createHmac('sha256', base).update('gateaway-pass-v1').digest('base64url');
  return process.env.NODE_ENV === 'production' ? null : 'local-development-pass-secret';
}
export const passEnabled = () => secret() !== null;

const sign = (body: string, key: string) => createHmac('sha256', key).update(body).digest('base64url').slice(0, 22);

/** the venue if it gives a discount that travellers may see (agreed, or planned deals in a demo build) */
export function passVenue(itemId: string, foods: Food[] = FOOD): (Food & { pct: number }) | null {
  const f = foods.find((x) => x.id === itemId);
  const pct = f ? passOf(f) : 0;
  return f && pct ? { ...f, pct } : null;
}

export function makeToken(planId: string, itemId: string, expires: Date): string | null {
  const key = secret();
  if (!key) return null;
  const body = `${planId}.${itemId}.${Math.floor(expires.getTime() / 60_000).toString(36)}`;
  return `${body}.${sign(body, key)}`;
}

export type Checked =
  | { ok: true; planId: string; itemId: string; expires: Date }
  | { ok: false; reason: 'invalid' | 'expired' | 'disabled'; planId?: string; itemId?: string; expires?: Date };

export function checkToken(token: string, now = new Date()): Checked {
  const key = secret();
  if (!key) return { ok: false, reason: 'disabled' };
  const parts = token.split('.');
  if (parts.length !== 4 || !/^GA-[A-Z0-9]{6}$/.test(parts[0]) || !/^[a-z0-9-]{1,40}$/.test(parts[1]) || !/^[a-z0-9]{1,10}$/.test(parts[2])) return { ok: false, reason: 'invalid' };
  const body = parts.slice(0, 3).join('.');
  const a = Buffer.from(parts[3]);
  const b = Buffer.from(sign(body, key));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: 'invalid' };
  const [planId, itemId] = parts;
  const expires = new Date(parseInt(parts[2], 36) * 60_000);
  return expires.getTime() < now.getTime() ? { ok: false, reason: 'expired', planId, itemId, expires } : { ok: true, planId, itemId, expires };
}

/** minutes from midnight of `day` (YYYY-MM-DD) in Amsterdam, as a moment in time */
export function amsterdamTime(day: string, minutes: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * 60_000;
  // Amsterdam is UTC+1 or UTC+2; read the offset that applies at that moment
  const off = (t: number) => {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Amsterdam', timeZoneName: 'longOffset' }).formatToParts(t).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+01:00';
    const mm = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return mm ? (mm[1] === '-' ? -1 : 1) * (+mm[2] * 60 + +mm[3]) : 60;
  };
  return new Date(guess - off(guess - off(guess) * 60_000) * 60_000);
}

const amsDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
/** "today", or the date in Amsterdam when it is another day */
export const dayLabel = (d: Date, now = new Date()) =>
  amsDay(d) === amsDay(now) ? 'today' : d.toLocaleDateString('en-GB', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short' });

export const hhmm = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });

/** the short code printed under the QR, for staff to type in or read out */
export const passCode = (planId: string, itemId: string) => `${planId}-${itemId.replace(/[^a-z0-9]/g, '').slice(0, 3).toUpperCase()}`;

/** the QR as an SVG string: black modules on white with the required quiet zone, sized by CSS */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="GateAway pass QR code"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}
