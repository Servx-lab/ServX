import { isAppError } from '@servx/errors';

import { toDatabaseError } from '../errors';

export type Level = 'serious' | 'warning' | 'tip';
export type Area = 'access' | 'speed' | 'space' | 'safety';

/** One place in the database that a check found. */
export interface Item {
  /** The table, index or query it is about. */
  target: string;
  detail: string;
  level: Level;
  /** The command that changes it. ServX only shows it. */
  fix?: string;
  /** What to know before running the command. */
  caution?: string;
}

export interface Check<C> {
  id: string;
  area: Area;
  /** The heading when it found something. */
  title: string;
  /** What is true when it found nothing. */
  fine: string;
  why: string;
  /** Resolves to null where the question makes no sense for this database. */
  run(context: C): Promise<Item[] | null>;
}

/** Thrown by a check that cannot answer, with what the user can do about it. */
export class NotChecked extends Error {
  constructor(message: string, readonly fix?: string) {
    super(message);
  }
}

/** Thrown by `guard` when no further question makes sense. */
export class ConnectionLost extends Error {
  constructor(readonly reason: unknown) {
    super('The connection to the database is gone');
  }
}

export interface Finding extends Pick<Check<unknown>, 'id' | 'area' | 'title' | 'why'> {
  level: Level;
  items: Item[];
  /** How many more there are than `items` shows. */
  more: number;
}

export interface CheckUp {
  findings: Finding[];
  /** What was looked at and is in order. */
  fine: string[];
  notChecked: { title: string; reason: string; fix?: string }[];
}

const MAX_ITEMS = 50;
const ORDER: Level[] = ['serious', 'warning', 'tip'];
const rank = (level: Level) => ORDER.indexOf(level);

/**
 * Asks one question after the other. One that fails says why and does not stop the rest.
 * `guard` puts the connection right again after a failed question, or throws ConnectionLost.
 */
export async function runChecks<C>(checks: Check<C>[], context: C, budgetMs: number, guard: <T>(work: () => Promise<T>) => Promise<T>): Promise<CheckUp> {
  const end = Date.now() + budgetMs;
  const result: CheckUp = { findings: [], fine: [], notChecked: [] };
  for (const check of checks) {
    const { id, area, title, why } = check;
    if (Date.now() > end) {
      result.notChecked.push({ title, reason: 'The database took too long to answer the questions before this one.' });
      continue;
    }
    try {
      const items = await guard(() => check.run(context));
      if (!items) continue;
      if (!items.length) {
        result.fine.push(check.fine);
        continue;
      }
      items.sort((a, b) => rank(a.level) - rank(b.level));
      result.findings.push({ id, area, title, why, level: items[0].level, items: items.slice(0, MAX_ITEMS), more: Math.max(0, items.length - MAX_ITEMS) });
    } catch (err) {
      if (err instanceof NotChecked) {
        result.notChecked.push({ title, reason: err.message, ...(err.fix ? { fix: err.fix } : {}) });
        continue;
      }
      if (err instanceof ConnectionLost) throw err.reason;
      const known = toDatabaseError(err);
      // A mistake of ours, not an answer of the database
      if (!isAppError(known)) throw err;
      console.warn(`[check-up] ${id}:`, (err as Error).message);
      result.notChecked.push({ title, reason: /needed more than/.test(known.message) ? 'The database took too long to answer.' : known.message });
    }
  }
  result.findings.sort((a, b) => rank(a.level) - rank(b.level));
  return result;
}

// ─── Words ───────────────────────────────────────────────────────────────────

export const count = (n: number, one: string, many = `${one}s`) => `${Math.round(n).toLocaleString('en-US')} ${Math.round(n) === 1 ? one : many}`;

export function size(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function duration(seconds: number): string {
  if (seconds < 1) return `${Math.max(1, Math.round(seconds * 1000))} ms`;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return seconds < 172_800 ? count(seconds / 3600, 'hour') : count(seconds / 86_400, 'day');
}

export const percent = (share: number) => `${share < 0.1 ? (share * 100).toFixed(1) : Math.round(share * 100)} %`;
