import { describe, expect, it } from 'vitest';
import { ACTIVITIES } from '@/data/catalog';
import { makeRanker } from './ranker';
import { bonusFor } from './learn';

describe('ranker', () => {
  it('scores interest overlap without embeddings', () => {
    const r = makeRanker(['museum']);
    const rijks = ACTIVITIES.find((a) => a.id === 'rijks')!;
    const bike = ACTIVITIES.find((a) => a.id === 'bike')!;
    expect(r(rijks)).toBeGreaterThan(r(bike));
  });
  it('adds the learned bonus', () => {
    const bike = ACTIVITIES.find((a) => a.id === 'bike')!;
    expect(makeRanker([], [{ itemId: 'bike', bonus: 0.5 }])(bike)).toBeCloseTo(0.5);
  });
});

describe('learning', () => {
  it('is neutral with no data and bounded', () => {
    expect(bonusFor({ itemId: 'x', shown: 0, skipped: 0, extended: 0, booked: 0 })).toBe(0);
    expect(bonusFor({ itemId: 'x', shown: 5, skipped: 500, extended: 0, booked: 0 })).toBe(-1);
  });
  it('rewards bookings and extensions, punishes skips', () => {
    expect(bonusFor({ itemId: 'x', shown: 30, skipped: 0, extended: 4, booked: 3 })).toBeGreaterThan(0);
    expect(bonusFor({ itemId: 'x', shown: 30, skipped: 10, extended: 0, booked: 0 })).toBeLessThan(0);
  });
});
