export interface FindingSpan {
  openedAt: string;
  closedAt: string | null;
}

export interface TrendPoint {
  time: number;
  open: number;
}

const POINTS = 60;

/**
 * Open findings over the last `rangeMs`, from the dates each finding was opened and closed.
 * Starts at the first finding when that is later: before it nothing was scanned, which is not "0 open".
 */
export function openFindingsTrend(history: FindingSpan[], rangeMs: number, now: number): TrendPoint[] {
  if (!history.length) return [];
  const spans = history.map((f) => ({
    opened: Date.parse(f.openedAt),
    closed: f.closedAt ? Date.parse(f.closedAt) : Infinity,
  }));
  const start = Math.min(now, Math.max(now - rangeMs, Math.min(...spans.map((s) => s.opened))));
  return Array.from({ length: POINTS + 1 }, (_, i) => {
    const time = start + ((now - start) * i) / POINTS;
    return { time, open: spans.filter((s) => s.opened <= time && s.closed > time).length };
  });
}
