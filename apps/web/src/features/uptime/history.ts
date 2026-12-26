import type { Slot } from './api';

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

/** The last `count` hours or days up to now, oldest first. Where nothing was checked there is null. Days are those of UTC, as on the server. */
export function fill<T extends Slot>(slots: T[], count: number, step: number, now: number): { at: number; slot: T | null }[] {
  const byStart = new Map(slots.map((slot) => [Date.parse(slot.at), slot]));
  const last = Math.floor(now / step) * step;
  return Array.from({ length: count }, (_, i) => {
    const at = last - (count - 1 - i) * step;
    return { at, slot: byStart.get(at) ?? null };
  });
}

/** "99.98 %" of the checks worked. Rounded down: one failure is never shown as 100 %. */
export function availability(slots: Slot[]): string | null {
  const checks = slots.reduce((sum, slot) => sum + slot.checks, 0);
  if (!checks) return null;
  const failures = slots.reduce((sum, slot) => sum + slot.failures, 0);
  if (!failures) return '100%';
  return `${(Math.floor(((checks - failures) / checks) * 10_000) / 100).toFixed(2)}%`;
}

export const daysUntil = (date: string, now: number): number => Math.floor((Date.parse(date) - now) / DAY);

const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? '' : 's'}`;

/** "12 minutes", "3 hours 5 minutes", "2 days" */
export function lasting(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return unit(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return unit(Math.round(hours / 24), 'day');
  return minutes % 60 ? `${unit(hours, 'hour')} ${unit(minutes % 60, 'minute')}` : unit(hours, 'hour');
}

export const milliseconds = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
