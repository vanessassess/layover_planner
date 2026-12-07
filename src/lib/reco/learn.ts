/* Turns what travellers did into ranking adjustments. Deliberately simple and explainable:
   a stop that people skip loses ranking, one they extend or book gains. Smoothed with a prior so a handful of
   plans can't swing it. Pure function, so it is unit-tested and the nightly cron only does I/O. */

export type ItemCounts = { itemId: string; shown: number; skipped: number; extended: number; booked: number };

const PRIOR = 10; // acts like 10 neutral plans per item

export function bonusFor(c: ItemCounts): number {
  const positive = c.extended + 2 * c.booked;
  const negative = c.skipped;
  const raw = (positive - negative) / (c.shown + PRIOR);
  return Math.max(-1, Math.min(1, Math.round(raw * 1000) / 1000));
}
