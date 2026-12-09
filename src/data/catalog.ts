/* Seed catalog, extracted from prototype/prototype_index.html.
   The database is the source of truth once seeded (see scripts/seed.ts); this file is the fallback
   and the input for the seed and embedding scripts. */
import raw from './catalog.json';
import type { Area } from '@/lib/airside';

export type Interest = 'museum' | 'food' | 'cafe' | 'shopping' | 'sports' | 'nature';
export type Budget = 'budget' | 'mid' | 'premium';
export type Booking = { p: string; label: string; url: string };

export type Activity = {
  id: string;
  name: string;
  short: string;
  kind: string;
  about: string;
  order: number; // position along the route from Centraal
  tags: Interest[];
  walk: number; // minutes from the previous stop
  need: number; // minutes to spend there
  cost: string | Record<Budget, string>;
  tip: string;
  q?: string;
  book?: Booking;
  stepFree?: boolean;
  pwdOnly?: boolean;
};

/** airside places. Facts come from the page in `src` (checked on `CHECKED`); a fact we don't know is left out. */
export type Space = {
  id: string; name: string; area: Area; where: string;
  quiet: number; // 1-5, our estimate
  wifi: string; power?: string; calls?: string; price: string; hours?: string;
  tags: string[]; paid: boolean; book?: Booking; note?: string; src: string;
};

export type Food = {
  id: string; name: string; kind: string; area: Area; where: string; hours?: string;
  wait: number; // minutes from ordering to food, our estimate
  tags: string[]; tip?: string; price?: string; src: string;
  /** GateAway pass discount in percent. Shown to travellers only once the venue has agreed (`passLive`);
      deals still in discussion show only where NEXT_PUBLIC_SHOW_PLANNED_DEALS=1 (pitch demos, previews). */
  pass?: number;
  passLive?: boolean;
};

export const ACTIVITIES = raw.acts as Activity[];
export const SPACES = raw.spaces as Space[];
export const FOOD = raw.food as Food[];
/** when the airside places were last checked against schiphol.nl */
export const CHECKED = raw.checked;
