import type { IncidentRow } from '../automedic/incidents';
import { WORKS_AGAIN } from '../automedic/incidents';
import type { EventKind } from './judge';

/** The deployment that went live last before an address broke. */
export interface Deployment {
  name: string;
  at: string;
  sha?: string | null;
  message?: string | null;
  url?: string | null;
  /** Where it can be taken back. */
  provider?: string;
  connectionId?: string;
  serviceId?: string;
}

/** A row of monitor_events, with the address it belongs to. */
export interface EventRow {
  id: string;
  monitor_id: string;
  user_id: string;
  kind: EventKind;
  started_at: string;
  noticed_at: string;
  reason: string;
  deployment: Deployment | Record<string, never> | null;
  ended_at: string | null;
  ended_how: 'fixed' | 'stopped' | null;
  monitors: { name: string };
}

export const UPTIME = 'uptime';
export const EVENT_COLUMNS = 'id, monitor_id, user_id, kind, started_at, noticed_at, reason, deployment, ended_at, ended_how, monitors(name)';

export const deploymentOf = (event: Pick<EventRow, 'deployment'>): Deployment | null => (event.deployment?.at ? (event.deployment as Deployment) : null);

/** The form in which alerts know incidents, so both go the same way to the user. */
export const asIncident = (event: EventRow): IncidentRow => ({
  id: event.id,
  user_id: event.user_id,
  connection_id: null,
  timestamp: event.started_at,
  status: event.ended_at ? 'RESOLVED' : 'ACTIVE',
  diagnosis: event.reason,
  event,
  metadata: {
    source: UPTIME,
    runId: event.id,
    group: `${event.monitor_id} ${event.kind}`,
    // A certificate that ends in 7 days is news again after the warning at 14
    sha: event.kind === 'certificate' ? event.id : null,
    name: event.monitors.name,
    detectedAt: event.noticed_at,
    // Nobody has to wait for more once the last deployment was looked for
    ...((event.deployment || event.kind === 'certificate') && { diagnosis: { kind: event.kind, readInMs: 0 } }),
    ...(event.ended_at && { fixed: { at: event.ended_at, how: event.ended_how === 'fixed' ? WORKS_AGAIN : 'You paused or changed it.' } }),
  },
});
