import { describe, expect, it } from 'vitest';
import { buildTimeline, fmt, plan, toMin, type PlanInput } from './timeModel';

// The prototype's reference flight: KL 0691 to Toronto, boarding 14:50
const base: PlanInput = {
  landing: toMin('08:35'),
  boarding: toMin('14:50'),
  buffer: 45,
  transport: 'train',
  bagsCheckedThrough: true,
  carry: 'small',
};

describe('buildTimeline', () => {
  it('counts back from boarding to the last train from Centraal', () => {
    const t = buildTimeline(base, false, false);
    expect(fmt(t.gateAt)).toBe('14:05');
    expect(fmt(t.backBy)).toBe('13:15'); // gate - walk 15 - passport 15 - security 20
    expect(fmt(t.dep)).toBe('12:53'); // trains leave Centraal at :03, :13 ... latest that is back 2 min early
    expect(fmt(t.leaveBy)).toBe('12:40');
    expect(fmt(t.cityAt)).toBe('09:20');
    expect(t.city).toBe(200);
  });

  it('adds locker and bag time when bags are not checked through', () => {
    const t = buildTimeline({ ...base, bagsCheckedThrough: false }, false, false);
    expect(t.d.passOut).toBe(50);
    expect(t.d.locker).toBe(15);
    expect(t.d.security).toBe(50);
  });

  it('gives a taxi no timetable but extra time at peak hour', () => {
    const t = buildTimeline({ ...base, transport: 'taxi' }, true, false);
    expect(t.d.trainBack).toBe(50);
    expect(t.dep).toBe(t.backBy - 2 - 50);
  });
});

describe('plan verdict', () => {
  it('is SAFE with 2+ hours in the city', () => {
    expect(plan(base).verdict).toBe('SAFE');
  });
  it('is MARGINAL when it only works off peak but still fits at peak', () => {
    expect(plan({ ...base, landing: toMin('10:15') }).verdict).toBe('MARGINAL');
  });
  it('is UNSAFE when peak-hour security would cut the city time too short', () => {
    const p = plan({ ...base, landing: toMin('10:30') });
    expect(p.verdict).toBe('UNSAFE');
    expect(p.why).toBe('time');
  });
  it('is BLOCKED for a non-Schengen arrival without the needed visa', () => {
    expect(plan({ ...base, arrivingNonSchengen: true, visaBlocked: true }).verdict).toBe('BLOCKED');
  });
});

describe('activities', () => {
  it('fit inside the city window and follow the route order', () => {
    const p = plan({ ...base, interests: ['food', 'cafe'] });
    expect(p.acts.length).toBeGreaterThan(0);
    expect(p.actEnd).toBeLessThanOrEqual(p.leaveBy);
    const orders = p.acts.map((a) => a.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });
  it('only offers step-free stops when assistance is needed', () => {
    const p = plan({ ...base, access: true, interests: ['museum', 'nature'] });
    expect(p.acts.every((a) => a.stepFree)).toBe(true);
  });
  it('covers every chosen interest before doubling up on one', () => {
    const ids = plan({ ...base, interests: ['museum', 'cafe'] }).acts;
    expect(ids.some((a) => a.tags.includes('museum'))).toBe(true);
    expect(ids.some((a) => a.tags.includes('cafe'))).toBe(true);
  });
  it('still respects the time budget when the interest stop is too long', () => {
    // 10:00 landing leaves too little time for the Rijksmuseum (30 + 75 min) next to other stops
    const p = plan({ ...base, landing: toMin('10:00'), interests: ['museum', 'cafe'] });
    expect(p.actEnd).toBeLessThanOrEqual(p.leaveBy);
  });
  it('uses an injected ranking from the recommender', () => {
    const p = plan({ ...base, interests: ['nature'], rank: (a) => (a.id === 'ferry' ? 10 : a.id === 'bike' ? 9 : 0) });
    expect(p.acts.map((a) => a.id)).not.toContain('ferry'); // ferry is assistance-only, ranking cannot override that
    expect(p.acts.map((a) => a.id)).toContain('bike');
  });
});
