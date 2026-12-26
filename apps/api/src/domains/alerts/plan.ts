import type { IncidentRow } from '../automedic/incidents';
import { WENT_BACK, WORKS_AGAIN } from '../automedic/incidents';

/** A row of alert_channels, as far as it decides what is told. */
export interface Channel {
  id: string;
  user_id: string;
  since: string;
  last_sent_at: string | null;
  tell_fixed: boolean;
  tell_previews: boolean;
}

/** A row of alert_messages: what a channel was told about one failure. */
export interface Told {
  channel_id: string;
  run_id: string;
  thing: string;
  sha: string | null;
  state: 'waiting' | 'told' | 'done';
  attempts: number;
  next_try: string;
}

export interface Plan {
  /** To tell now: new failures, and ones that could not be delivered before (`told`). */
  failed: { row: IncidentRow; told?: Told }[];
  fixed: { row: IncidentRow; told: Told }[];
  /** Nothing more to say about these. */
  over: Told[];
}

const NEWS = 24 * 60 * 60 * 1000;
/** The cause is usually known within seconds. A message without it is better than a late one. */
export const WAIT_FOR_CAUSE = 30_000;
/** What fails or works again within this time after a message is collected into the next one. */
export const GATHER = 60_000;

/**
 * What one channel has to be told now. It is worked out from what is stored, not from events,
 * so a restart, a lost connection or a second server cannot make a failure go untold.
 */
export function plan(channel: Channel, incidents: IncidentRow[], messages: Told[], now = Date.now()): Plan {
  const result: Plan = { failed: [], fixed: [], over: [] };
  const mine = messages.filter((m) => m.channel_id === channel.id);
  // GitHub and the hosting account can report the same deployment. The run is the same, the incident is not.
  const known = new Map(mine.map((m) => [m.run_id, m]));
  const present = new Set<string>();
  const gathering = channel.last_sent_at !== null && now - Date.parse(channel.last_sent_at) < GATHER;
  const due = (m: Told) => !gathering && Date.parse(m.next_try) <= now;
  const broken = mine.filter((m) => m.state !== 'done').map((m) => ({ thing: m.thing, sha: m.sha }));

  for (const row of [...incidents].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))) {
    const { runId, group = '', sha = null, fixed, detectedAt, diagnosis, production } = row.metadata;
    if (!runId || present.has(runId)) continue;
    present.add(runId);
    const told = known.get(runId);
    const resolved = row.status === 'RESOLVED';

    if (told) {
      if (told.state === 'done') continue;
      if (!resolved) {
        if (told.state === 'waiting' && due(told)) result.failed.push({ row, told });
      } else if (told.state === 'waiting' || !channel.tell_fixed || ![WORKS_AGAIN, WENT_BACK].includes(fixed?.how ?? '')) {
        // Fixed before anyone was told, or closed by the user or because the branch is gone
        result.over.push(told);
      } else if (due(told)) {
        result.fixed.push({ row, told });
      }
      continue;
    }

    const noticed = Date.parse(detectedAt ?? row.timestamp);
    if (resolved || Date.parse(row.timestamp) < now - NEWS || noticed <= Date.parse(channel.since)) continue;
    if (production === false && !channel.tell_previews) continue;
    // The same commit failing again, by hand or on a schedule, is no news while it is still broken
    if (broken.some((b) => b.thing === group && b.sha === sha)) continue;
    broken.push({ thing: group, sha });
    if (gathering || (!diagnosis && now - noticed < WAIT_FOR_CAUSE)) continue;
    result.failed.push({ row });
  }
  result.over.push(...mine.filter((m) => m.state !== 'done' && !present.has(m.run_id)));
  return result;
}

/** One entry for each thing that works again, however often it had failed. The first failure tells how long it was broken. */
export function oncePerThing(rows: IncidentRow[]): IncidentRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const thing = row.metadata.group ?? row.id;
    return !seen.has(thing) && Boolean(seen.add(thing));
  });
}
