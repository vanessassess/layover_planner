import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { acceptLine } from './llm';

describe('acceptLine', () => {
  it('keeps a plain sentence and strips quotes', () => {
    expect(acceptLine('"Wander quiet canals lined with old merchant houses."')).toBe('Wander quiet canals lined with old merchant houses.');
  });
  it('allows centuries but rejects other numbers', () => {
    expect(acceptLine('A calm courtyard from the 14th century, hidden off Spui.')).not.toBeNull();
    expect(acceptLine('Tickets cost €25 and it opens at 9:00.')).toBeNull();
  });
  it('rejects empty, rambling or multi-line output', () => {
    expect(acceptLine('ok')).toBeNull();
    expect(acceptLine('First line.\nSecond line.')).toBeNull();
    expect(acceptLine('x'.repeat(200))).toBeNull();
  });
});
