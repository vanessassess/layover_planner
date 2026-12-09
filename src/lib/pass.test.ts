import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Food } from '@/data/catalog';
import { amsterdamTime, checkToken, dayLabel, hhmm, makeToken, passCode, passVenue, qrSvg } from './pass';

const now = new Date('2026-12-10T12:00:00Z');
const later = new Date('2026-12-10T15:00:00Z');

describe('pass token', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('round-trips plan, venue and expiry', () => {
    const t = makeToken('GA-F628QQ', 'moods', later)!;
    expect(checkToken(t, now)).toEqual({ ok: true, planId: 'GA-F628QQ', itemId: 'moods', expires: later });
  });

  it('refuses a changed venue, plan or expiry', () => {
    const [plan, item, exp, sig] = makeToken('GA-F628QQ', 'moods', later)!.split('.');
    expect(checkToken([plan, 'baskets', exp, sig].join('.'), now)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkToken(['GA-AAAAAA', item, exp, sig].join('.'), now)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkToken([plan, item, (parseInt(exp, 36) + 600).toString(36), sig].join('.'), now)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkToken('rubbish', now)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('runs out after its expiry', () => {
    const t = makeToken('GA-F628QQ', 'moods', now)!;
    expect(checkToken(t, later)).toMatchObject({ ok: false, reason: 'expired', itemId: 'moods' });
  });

  it('a token signed with another secret is not valid', () => {
    vi.stubEnv('PASS_SECRET', 'first-secret-0123456789');
    const t = makeToken('GA-F628QQ', 'moods', later)!;
    vi.stubEnv('PASS_SECRET', 'other-secret-0123456789');
    expect(checkToken(t, now)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('without PASS_SECRET, signs with a key derived from the deployment\'s other secret', () => {
    vi.stubEnv('PASS_SECRET', '');
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('ADMIN_PASSWORD', 'admin-password-0123');
    const t = makeToken('GA-F628QQ', 'moods', later)!;
    expect(checkToken(t, now).ok).toBe(true);
    vi.stubEnv('ADMIN_PASSWORD', 'another-password-0123');
    expect(checkToken(t, now)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('is off in production without any secret', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PASS_SECRET', '');
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('ADMIN_PASSWORD', '');
    expect(makeToken('GA-F628QQ', 'moods', later)).toBeNull();
    expect(checkToken('GA-F628QQ.moods.1.x', now)).toEqual({ ok: false, reason: 'disabled' });
  });
});

describe('pass venue', () => {
  const foods = [{ id: 'deal', pass: 10 }, { id: 'none' }] as Food[];

  it('only venues with a deal', () => {
    expect(passVenue('deal', foods)?.pct).toBe(10);
    expect(passVenue('none', foods)).toBeNull();
    expect(passVenue('unknown', foods)).toBeNull();
  });
});

describe('pass helpers', () => {
  it('reads boarding time in Amsterdam, winter and summer', () => {
    expect(amsterdamTime('2026-12-10', 16 * 60 + 20).toISOString()).toBe('2026-12-10T15:20:00.000Z');
    expect(amsterdamTime('2026-07-10', 16 * 60 + 20).toISOString()).toBe('2026-07-10T14:20:00.000Z');
    expect(amsterdamTime('2026-12-10', 24 * 60 + 30).toISOString()).toBe('2026-12-10T23:30:00.000Z'); // 00:30 next day
    expect(hhmm(new Date('2026-12-10T15:20:00Z'))).toBe('16:20');
    expect(dayLabel(new Date('2026-12-10T15:20:00Z'), now)).toBe('today');
    expect(dayLabel(new Date('2026-12-10T23:30:00Z'), now)).toBe('11 Dec'); // 00:30 in Amsterdam
  });

  it('prints a short code and a QR', () => {
    expect(passCode('GA-F628QQ', 'moods')).toBe('GA-F628QQ-MOO');
    const svg = qrSvg('https://example.com/p/GA-F628QQ.moods.abc.def');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('fill="#000"');
  });
});
