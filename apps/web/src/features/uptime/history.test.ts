import { describe, expect, it } from 'vitest';
import { availability, DAY, daysUntil, fill, HOUR, lasting, milliseconds } from './history';

const now = Date.parse('2026-12-26T15:20:00Z');
const slot = (at: string, checks: number, failures = 0) => ({ at, checks, failures });

describe('uptime history', () => {
  it('leaves a gap where nothing was checked', () => {
    const hours = fill([slot('2026-12-26T15:00:00+00:00', 20), slot('2026-12-26T13:00:00+00:00', 60)], 4, HOUR, now);
    expect(hours.map((h) => h.slot?.checks ?? null)).toEqual([null, 60, null, 20]);
    const days = fill([slot('2026-12-25T00:00:00+00:00', 1440)], 30, DAY, now);
    expect(days).toHaveLength(30);
    expect(days[28].slot?.checks).toBe(1440);
    expect(days[29]).toEqual({ at: Date.parse('2026-12-26T00:00:00Z'), slot: null });
  });

  it('never calls a failure 100%', () => {
    expect(availability([])).toBeNull();
    expect(availability([slot('x', 1440)])).toBe('100%');
    expect(availability([slot('x', 43_200, 1)])).toBe('99.99%');
    expect(availability([slot('x', 3, 3)])).toBe('0.00%');
  });

  it('counts whole days until a certificate ends', () => {
    expect(daysUntil('2026-12-27T15:00:00Z', now)).toBe(0);
    expect(daysUntil('2027-01-05T15:20:00Z', now)).toBe(10);
  });

  it('writes times the way people say them', () => {
    expect([10_000, 12 * 60_000, HOUR, HOUR + 60_000, 50 * HOUR].map(lasting)).toEqual(['1 minute', '12 minutes', '1 hour', '1 hour 1 minute', '2 days']);
    expect([85, 999, 1500].map(milliseconds)).toEqual(['85 ms', '999 ms', '1.5 s']);
  });
});
