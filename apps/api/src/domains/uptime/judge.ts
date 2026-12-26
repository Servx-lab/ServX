import { day, type Result } from './check';

export type State = 'waiting' | 'up' | 'down';

/** A row of monitors. */
export interface Monitor {
  id: string;
  user_id: string;
  url: string;
  name: string;
  expect_status: number | null;
  expect_text: string | null;
  enabled: boolean;
  state: State;
  streak: number;
  failing_since: string | null;
  next_check: string;
  checked_at: string | null;
  answer_ms: number | null;
  status: number | null;
  reason: string | null;
  cert_expires: string | null;
}

export type EventKind = 'down' | 'certificate';

export interface NewEvent {
  id: string;
  kind: EventKind;
  started_at: string;
  reason: string;
}

export interface Judgement {
  set: Pick<Monitor, 'state' | 'streak' | 'failing_since' | 'next_check' | 'checked_at' | 'answer_ms' | 'status' | 'reason' | 'cert_expires'>;
  /** What is wrong now. The same event is named by every check until it ends, and stored once. */
  events: NewEvent[];
  /** Kinds of events that are over. */
  fixed: EventKind[];
  change: 'down' | 'up' | null;
}

const DAY = 24 * 60 * 60 * 1000;
export const EVERY = 60_000;
/** When a check says something new, it is looked at again this soon. */
export const AGAIN = 20_000;
/** So many checks in a row decide. One lost answer wakes nobody. */
const SURE = 2;
const WARN_DAYS = [1, 7, 14];

const at = (ms: number) => new Date(ms).toISOString();

/** What one check means for an address, given what was known before. */
export function judge(monitor: Monitor, result: Result, now = Date.now()): Judgement {
  const { ok } = result;
  const seen: State = ok ? 'up' : 'down';
  let state = monitor.state;
  let streak = seen === state ? 0 : monitor.streak + 1;
  // Nobody has to be told that a new address works, so its first answer is enough
  if (streak >= SURE || (state === 'waiting' && ok)) {
    state = seen;
    streak = 0;
  }
  const failingSince = ok && state !== 'down' ? null : monitor.failing_since ?? (ok ? null : at(now));

  const events: NewEvent[] = [];
  const fixed: EventKind[] = [];
  if (state === 'down' && !ok) {
    events.push({ id: `${monitor.id}-down-${Date.parse(failingSince!)}`, kind: 'down', started_at: failingSince!, reason: result.reason! });
  }
  if (state === 'up') fixed.push('down');

  if (result.certExpires) {
    const ends = result.certExpires.getTime();
    const left = (ends - now) / DAY;
    // Certificates are renewed when a third of their time is left. One made for 6 days is not late at 5
    const step = WARN_DAYS.find((days) => left <= days && days <= result.certDays / 3);
    if (!step) fixed.push('certificate');
    // An ended certificate is an outage already
    else if (left > 0) {
      const days = Math.max(1, Math.round(left));
      events.push({
        id: `${monitor.id}-cert-${ends}-${step}`,
        kind: 'certificate',
        started_at: at(now),
        reason: `The certificate ends on ${day(result.certExpires)}, in ${days} day${days === 1 ? '' : 's'}. After that, browsers warn visitors.`,
      });
    }
  }

  return {
    set: {
      state,
      streak,
      failing_since: failingSince,
      next_check: at(now + (streak ? AGAIN : EVERY)),
      checked_at: at(now),
      answer_ms: ok ? result.ms : null,
      status: result.status,
      reason: result.reason,
      cert_expires: result.certExpires?.toISOString() ?? null,
    },
    events,
    fixed,
    change: state !== monitor.state && (state === 'down' || monitor.state === 'down') ? (state as 'down' | 'up') : null,
  };
}
