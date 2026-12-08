/* Airside stay helpers, shared by the results and live screens (same rules as the prototype). */
import { FOOD, SPACES, type Food, type Space } from '@/data/catalog';
import { boarding, type State } from './state';

/** paid places only if the user allows them, most matching chips first, then closest */
export function pickSpaces(chips: string[]) {
  const sc = (x: Space) => x.tags.filter((t) => chips.includes(t)).length;
  return SPACES.filter((x) => !x.paid || chips.includes('paid')).sort((a, b) => sc(b) - sc(a) || a.walk - b.walk).slice(0, 3);
}
export const foodList = () => FOOD.filter((f) => f.tags.includes('food') && f.id !== 'grachten').concat(FOOD.filter((f) => f.id === 'grachten'));
export const coffeeList = () => FOOD.filter((f) => f.tags.includes('coffee')).sort((a, b) => (b.pass ?? 0) - (a.pass ?? 0));

export function stayTimes(s: State) {
  const board = boarding(s)!.min;
  // with assistance, the meeting point (not the gate) is the deadline: staff need about 40 min to bring you to the gate
  const assistMeet = board - s.buffer - 40;
  const leaveFor = (walk: number) => (s.access ? assistMeet - walk - 5 : board - s.buffer - walk - 5);
  return { assistMeet, leaveFor, spaceLeave: (x: Space) => leaveFor(x.walk), orderBy: (f: Food) => leaveFor(f.walk) - f.wait - 20 };
}

/** the places the user has planned (their pick, else the best match) */
export function stayPicks(s: State) {
  const sp = pickSpaces(s.stayChips).find((x) => x.id === s.space) ?? pickSpaces(s.stayChips)[0];
  const food = FOOD.find((f) => f.id === s.food) ?? foodList()[0];
  const coffee = FOOD.find((f) => f.id === s.coffee) ?? coffeeList()[0];
  const wantCoffee = s.stayChips.includes('coffee');
  const wantFood = s.stayChips.includes('food') || !wantCoffee;
  return { sp, food, coffee, wantCoffee, wantFood };
}
