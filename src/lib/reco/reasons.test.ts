import { describe, expect, it } from 'vitest';
import type { Activity } from '@/data/catalog';
import { reasonFor, type ReasonFile } from './reasons';

const act = { id: 'x', kind: 'Catalog text', tags: ['food', 'cafe'] } as unknown as Activity;
const file: ReasonFile = { model: 't', generatedAt: '', items: { x: { food: 'Food line.', cafe: 'Café line.', general: 'General line.' } } };

describe('reasonFor', () => {
  it("uses the stop's most relevant tag the traveller picked", () => {
    expect(reasonFor(act, ['cafe', 'food'], file)).toBe('Food line.'); // tag order of the stop, not of the chips
    expect(reasonFor(act, ['cafe'], file)).toBe('Café line.');
  });
  it('falls back to the general line, then to the catalog text', () => {
    expect(reasonFor(act, ['museum'], file)).toBe('General line.');
    expect(reasonFor({ ...act, id: 'new' } as Activity, ['food'], file)).toBe('Catalog text');
  });
  it('has a line for every stop in the shipped catalog', async () => {
    const { ACTIVITIES } = await import('@/data/catalog');
    const shipped = (await import('@/data/reasons.json')).default as ReasonFile;
    for (const a of ACTIVITIES) expect(shipped.items[a.id]?.general, a.id).toBeTruthy();
  });
});
