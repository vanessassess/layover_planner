/* Airside stay helpers, shared by the results and live screens.
   After a transfer you are on the side of passport control your next flight leaves from, so only places on
   that side are suggested, only when they are open, with walking times to the actual gate. */
import { FOOD, SPACES, type Food, type Space } from '@/data/catalog';
import { AREA_NAME, isOpen, sideOf, walkToGate, type Area } from '@/lib/airside';
import { boarding, departureSide, gate, landingMin, type State } from './state';

export { departureSide };

/** where the traveller is after landing: passport control only when crossing between the two sides */
/** true when the transfer crosses passport control (Schengen <-> non-Schengen); null when we can't tell */
export function crossesPassport(s: State): boolean | null {
  const to = departureSide(s);
  const from = s.manual ? (s.manualNonSchengen ? 'non-schengen' : 'schengen') : s.arrival.flight?.routeArea ? (s.arrival.flight.routeArea === 'schengen' ? 'schengen' : 'non-schengen') : null;
  return from && to ? from !== to : null;
}

export function transferStep(s: State) {
  const to = departureSide(s);
  const area = to === 'schengen' ? 'the Lounge 1 area' : to === 'non-schengen' ? 'Lounges 2 and 3' : 'your departure area';
  const cross = crossesPassport(s);
  return {
    title: to ? `Transfer to ${to === 'schengen' ? 'Lounge 1' : 'Lounge 2'}` : 'Transfer to your departure area',
    sub: cross ? `Follow the Transfer signs through passport control to ${area}.` : `Follow the Transfer signs to ${area}.`,
  };
}

/** the pass discount to show for a venue, or 0 (see Food.pass) */
export const passOf = (f: Pick<Food, 'pass' | 'passLive'>, showPlanned = process.env.NEXT_PUBLIC_SHOW_PLANNED_DEALS === '1') =>
  f.pass && (f.passLive || showPlanned) ? f.pass : 0;

export const walkFor = (s: State, area: Area) => walkToGate(area, gate(s), departureSide(s));
export const areaName = (a: Area) => AREA_NAME[a];

export function stayTimes(s: State) {
  const board = boarding(s)!.min;
  // with assistance, the meeting point (not the gate) is the deadline: staff need about 40 min to bring you to the gate
  const assistMeet = board - s.buffer - 40;
  const leaveFor = (walk: number) => (s.access ? assistMeet - walk - 5 : board - s.buffer - walk - 5);
  return {
    assistMeet,
    leaveFor,
    spaceLeave: (x: Space) => leaveFor(walkFor(s, x.area)),
    orderBy: (f: Food) => leaveFor(walkFor(s, f.area)) - f.wait - 20,
  };
}

const onSide = (s: State) => {
  const side = departureSide(s);
  return (a: Area) => !side || sideOf(a) === side;
};

/** paid places only if the user allows them, open when you get there, most matching chips first, then closest */
export function pickSpaces(s: State) {
  const ok = onSide(s);
  const start = (landingMin(s) ?? 0) + 45; // after the transfer
  const sc = (x: Space) => x.tags.filter((t) => s.stayChips.includes(t)).length;
  return SPACES.filter((x) => ok(x.area) && (!x.paid || s.stayChips.includes('paid')) && isOpen(x.hours, start))
    .sort((a, b) => sc(b) - sc(a) || walkFor(s, a.area) - walkFor(s, b.area))
    .slice(0, 4);
}

/** open by the time you need to order, closest to the gate first */
function openNear(s: State, list: Food[]) {
  const ok = onSide(s);
  const t = stayTimes(s);
  return list.filter((f) => ok(f.area) && isOpen(f.hours, t.orderBy(f))).sort((a, b) => walkFor(s, a.area) - walkFor(s, b.area));
}
export const foodList = (s: State) => openNear(s, FOOD.filter((f) => f.tags.includes('food'))).slice(0, 6);
export const coffeeList = (s: State) => openNear(s, FOOD.filter((f) => f.tags.includes('coffee'))).slice(0, 6);

/** the places the user has planned (their pick, else the best match). Any of them can be missing at night. */
export function stayPicks(s: State) {
  const spaces = pickSpaces(s);
  const foods = foodList(s);
  const coffees = coffeeList(s);
  const sp = spaces.find((x) => x.id === s.space) ?? spaces[0] ?? null;
  const food = foods.find((f) => f.id === s.food) ?? foods[0] ?? null;
  // a different place for the coffee break than for the meal, unless the traveller picked it
  const coffee = coffees.find((f) => f.id === s.coffee) ?? coffees.find((f) => f.id !== food?.id) ?? coffees[0] ?? null;
  const wantCoffee = s.stayChips.includes('coffee') && !!coffee;
  const wantFood = (s.stayChips.includes('food') || !s.stayChips.includes('coffee')) && !!food;
  return { sp, food, coffee, wantCoffee, wantFood, spaces, foods, coffees };
}
