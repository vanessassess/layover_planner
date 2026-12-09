import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAdmin } from './auth';
import { csvCell, layoverBucket, summarize, toCsv, type Rows } from './insights';

const basic = (user: string, pw: string) => 'Basic ' + Buffer.from(`${user}:${pw}`).toString('base64');

describe('admin password', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('accepts the right password with any user name', () => {
    vi.stubEnv('ADMIN_PASSWORD', 'correct-horse-battery');
    expect(isAdmin(basic('anyone', 'correct-horse-battery'))).toBe(true);
    expect(isAdmin(basic('admin', 'correct-horse-batter'))).toBe(false);
    expect(isAdmin(basic('admin', 'correct-horse-battery!'))).toBe(false);
    expect(isAdmin(null)).toBe(false);
    expect(isAdmin('Bearer correct-horse-battery')).toBe(false);
  });

  it('is off without a password, or with a short one', () => {
    vi.stubEnv('ADMIN_PASSWORD', '');
    expect(isAdmin(basic('a', ''))).toBe(false);
    vi.stubEnv('ADMIN_PASSWORD', 'short');
    expect(isAdmin(basic('a', 'short'))).toBe(false);
  });
});

const d = (s: string) => new Date(`2026-12-${s}T10:00:00Z`);
const rows: Rows = {
  names: { rijks: 'Rijksmuseum', library: 'Airport Library' },
  plans: [
    { id: 'GA-AAAAAA', createdAt: d('09'), mode: 'explore', verdict: 'SAFE', itemIds: ['rijks'], inputs: { landing: 360, boarding: 765 }, rankerVersion: 'v1' },
    { id: 'GA-BBBBBB', createdAt: d('08'), mode: 'stay', verdict: 'SAFE', itemIds: ['library'], inputs: { landing: 660, boarding: 980 }, rankerVersion: 'v1' },
    { id: 'GA-CCCCCC', createdAt: d('01'), mode: 'explore', verdict: 'MARGINAL', itemIds: ['rijks'], inputs: { landing: 600, boarding: 820 }, rankerVersion: 'v1' },
  ],
  events: [
    { planId: 'GA-AAAAAA', createdAt: d('09'), type: 'extend', itemId: 'rijks', payload: { minutes: 15 } },
    { planId: 'GA-AAAAAA', createdAt: d('09'), type: 'arrived_gate', itemId: null, payload: {} },
    { planId: 'GA-AAAAAA', createdAt: d('09'), type: 'flight_change', itemId: null, payload: { change: 'gate:F5' } },
    { planId: 'GA-CCCCCC', createdAt: d('01'), type: 'skip', itemId: 'rijks', payload: null },
  ],
  feedback: [
    { id: 1, planId: 'GA-AAAAAA', createdAt: d('09'), confidence: '4', times: 'tight', stepsOff: ['trainBack', 'security'], followedPlan: 'all', pmf: 'very', improve: 'More food options', contactOk: true, email: 'a@example.com', context: { mode: 'explore', verdict: 'SAFE' } },
    { id: 2, planId: null, createdAt: d('08'), confidence: '2', times: 'tight', stepsOff: ['security'], followedPlan: 'some', pmf: 'not', improve: '  ', contactOk: false, email: null, context: { mode: 'explore' } },
    { id: 3, planId: 'GA-BBBBBB', createdAt: d('08'), confidence: '5', times: 'right', stepsOff: [], followedPlan: 'yes', pmf: 'very', improve: null, contactOk: false, email: null, context: null },
  ],
};

describe('summarize', () => {
  const S = summarize(rows, d('09'));

  it('counts plans, the live funnel and recent activity', () => {
    expect(S.plans).toMatchObject({ total: 3, lastWeek: 2, byMode: { explore: 2, stay: 1 }, byVerdict: { SAFE: 2, MARGINAL: 1 } });
    expect(S.funnel).toEqual({ plans: 3, live: 2, atGate: 1, feedback: 2 });
    expect(S.flightChanges).toEqual({ gate: 1 });
  });

  it('splits feedback by mode, from the context or else from the plan', () => {
    expect(S.feedback.byMode.explore.n).toBe(2);
    expect(S.feedback.byMode.stay.n).toBe(1);
    expect(S.feedback.byMode.explore.confidence.avg).toBe(3);
    expect(S.feedback.byMode.explore.stepsOff.tight).toEqual({ trainBack: 1, security: 2 });
    expect(S.feedback.all.pmfVery).toBeCloseTo(2 / 3);
  });

  it('lists what happened to each stop', () => {
    expect(S.items.find((x) => x.id === 'rijks')).toMatchObject({ name: 'Rijksmuseum', shown: 2, extend: 1, skip: 1 });
  });

  it('keeps only real comments and only consented emails', () => {
    expect(S.comments.map((c) => c.text)).toEqual(['More food options']);
    expect(S.contacts.map((c) => c.email)).toEqual(['a@example.com']);
  });

  it('buckets layover length', () => {
    expect(layoverBucket({ landing: 600, boarding: 820 })).toBe('under 4 h');
    expect(layoverBucket({ landing: 360, boarding: 765 })).toBe('6 to 8 h');
    expect(layoverBucket({ landing: '08:35', boarding: '14:50' })).toBe('6 to 8 h');
    expect(layoverBucket({ landing: '22:00', boarding: '07:30' })).toBe('8 h or more');
    expect(layoverBucket(null)).toBeNull();
  });
});

describe('CSV', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a, "b"\nc')).toBe('"a, ""b""\nc"');
    expect(csvCell(['x', 'y'])).toBe('x|y');
    expect(csvCell(null)).toBe('');
  });

  it('never lets a spreadsheet run a cell as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@a')).toBe("'@a");
  });

  it('writes a header and one line per row', () => {
    expect(toCsv([{ a: 1, b: 'x' }, { a: 2 }], ['a', 'b'])).toBe('a,b\r\n1,x\r\n2,\r\n');
  });
});
