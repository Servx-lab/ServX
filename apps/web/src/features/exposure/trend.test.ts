import { describe, expect, it } from 'vitest';

import { openFindingsTrend } from './trend';

const DAY = 86_400_000;
const now = Date.parse('2026-12-17T00:00:00Z');
const daysAgo = (n: number) => new Date(now - n * DAY).toISOString();

describe('openFindingsTrend', () => {
  it('draws nothing when there are no findings', () => {
    expect(openFindingsTrend([], 30 * DAY, now)).toEqual([]);
  });

  it('counts a finding only between its open and close dates', () => {
    const trend = openFindingsTrend(
      [
        { openedAt: daysAgo(90), closedAt: daysAgo(10) },
        { openedAt: daysAgo(5), closedAt: null },
      ],
      30 * DAY,
      now
    );
    const openAt = (days: number) => trend.filter((p) => p.time <= now - days * DAY).at(-1)?.open;
    expect(openAt(30)).toBe(1);
    expect(openAt(8)).toBe(0);
    expect(trend.at(-1)).toEqual({ time: now, open: 1 });
  });

  it('starts at the first finding instead of showing zero before the first scan', () => {
    const trend = openFindingsTrend([{ openedAt: daysAgo(3), closedAt: null }], 365 * DAY, now);
    expect(trend[0]).toEqual({ time: now - 3 * DAY, open: 1 });
  });
});
