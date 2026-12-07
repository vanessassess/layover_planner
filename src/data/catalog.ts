/* Seed catalog, extracted from prototype/prototype_index.html.
   The database is the source of truth once seeded (see scripts/seed.ts); this file is the fallback
   and the input for the seed and embedding scripts. */
import raw from './catalog.json';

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

export type Space = {
  id: string; name: string; where: string; quiet: number; wifi: string; power: string; calls: string;
  price: string; walk: number; tags: string[]; paid: boolean; book?: Booking;
};

export type Food = {
  id: string; name: string; kind: string; price: string; wait: number; walk: number; tags: string[]; tip: string; pass?: number;
};

export const ACTIVITIES = raw.acts as Activity[];
export const SPACES = raw.spaces as Space[];
export const FOOD = raw.food as Food[];
