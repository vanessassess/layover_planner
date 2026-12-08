/* Time helpers shared by server and browser. Plan times are minutes since midnight of the landing day
   (Amsterdam time); values past 1440 mean the next day. */

const pad = (n: number) => String(n).padStart(2, '0');
const mod = (a: number, m: number) => ((a % m) + m) % m;

export const fmt = (min: number) => {
  const m = mod(Math.round(min), 1440);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

export const dur = (min: number) => {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
};

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** today's date in Amsterdam, YYYY-MM-DD */
export const amsToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());

/** Amsterdam calendar date of an ISO timestamp, YYYY-MM-DD */
export const amsDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date(iso));

/** minutes since midnight in Amsterdam local time */
export function amsMinutes(iso: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === 'hour')!.value);
  const m = Number(parts.find((p) => p.type === 'minute')!.value);
  return h * 60 + m;
}

/** minutes of `iso` counted from midnight of `day` (Amsterdam), so an overnight connection gets values past 1440 */
export function minutesFromDay(iso: string, day: string): number {
  const days = Math.round((Date.parse(amsDate(iso)) - Date.parse(day)) / 86_400_000);
  return days * 1440 + amsMinutes(iso);
}
