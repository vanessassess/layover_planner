import { describe, expect, it } from 'vitest';
import { FOOD, SPACES } from '@/data/catalog';
import { AREA_NAME, gateSide, gateWalkFromSecurity, isOpen, parseGate, sideOf, walkToGate, type Area } from './airside';

describe('gates and sides', () => {
  it('splits pier D by gate number', () => {
    expect(parseGate('D7')).toEqual({ pier: 'D-N', n: 7 });
    expect(parseGate('D64')).toEqual({ pier: 'D-S', n: 64 });
    expect(parseGate('f5')).toEqual({ pier: 'F', n: 5 });
    expect(parseGate(null)).toBeNull();
    expect(parseGate('Z9')).toBeNull();
  });

  it('knows which side of passport control a gate is on', () => {
    expect(gateSide('B20')).toBe('schengen');
    expect(gateSide('D64')).toBe('schengen');
    expect(gateSide('M3')).toBe('schengen');
    expect(gateSide('D7')).toBe('non-schengen');
    expect(gateSide('E7')).toBe('non-schengen');
    expect(gateSide('G4')).toBe('non-schengen');
    expect(gateSide('H2')).toBe('non-schengen');
  });
});

describe('walking estimates', () => {
  it('is short on the same pier and longer to the far end', () => {
    expect(walkToGate('E', 'E2')).toBeLessThan(walkToGate('E', 'E24'));
    expect(walkToGate('F', 'F5')).toBeLessThanOrEqual(5);
  });

  it('grows with distance along the corridor', () => {
    expect(walkToGate('L2', 'E7')).toBeLessThan(walkToGate('L2', 'G7'));
    expect(walkToGate('L1', 'C10')).toBeLessThan(walkToGate('L1', 'M3'));
  });

  it('assumes a mid-pier gate when none is assigned yet', () => {
    expect(walkToGate('L2', null, 'non-schengen')).toBeGreaterThanOrEqual(5);
  });

  it('is never instant from security', () => {
    for (const g of ['B13', 'C4', 'D1', 'D59', 'E2', 'F2', 'G2', 'H1', 'M1']) expect(gateWalkFromSecurity(g, null)).toBeGreaterThanOrEqual(3);
  });
});

describe('opening hours', () => {
  it('handles normal, all-day and past-midnight hours', () => {
    expect(isOpen('06:30-21:00', 6 * 60 + 29)).toBe(false);
    expect(isOpen('06:30-21:00', 6 * 60 + 30)).toBe(true);
    expect(isOpen('06:30-21:00', 21 * 60)).toBe(false);
    expect(isOpen('24/7', 3 * 60)).toBe(true);
    expect(isOpen(undefined, 3 * 60)).toBe(true);
    expect(isOpen('20:00-02:00', 1 * 60)).toBe(true);
    expect(isOpen('20:00-02:00', 12 * 60)).toBe(false);
    expect(isOpen('06:00-21:00', 1440 + 7 * 60)).toBe(true); // next day
  });
});

describe('catalog', () => {
  const areas = Object.keys(AREA_NAME) as Area[];
  it('places every space and food venue in a known area, with a source', () => {
    for (const x of [...SPACES, ...FOOD]) {
      expect(areas).toContain(x.area);
      expect(x.src).toMatch(/^https:\/\//);
      if (x.hours) expect(x.hours === '24/7' || /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(x.hours)).toBe(true);
    }
  });

  it('has food, coffee and a free place to sit on both sides of passport control, around the clock', () => {
    for (const side of ['schengen', 'non-schengen'] as const) {
      const f = FOOD.filter((x) => sideOf(x.area) === side);
      expect(f.some((x) => x.tags.includes('food') && x.hours === '24/7')).toBe(true);
      expect(f.some((x) => x.tags.includes('coffee') && x.hours === '24/7')).toBe(true);
      expect(SPACES.some((x) => sideOf(x.area) === side && !x.paid && (!x.hours || x.hours === '24/7'))).toBe(true);
    }
  });
});
