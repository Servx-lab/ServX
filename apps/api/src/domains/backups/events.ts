import type { IncidentRow } from '../automedic/incidents';
import { WORKS_AGAIN } from '../automedic/incidents';

/** A row of backup_runs, with the database it is about: one that failed, or whose file is not right. */
export interface TroubleRow {
  id: string;
  plan_id: string;
  user_id: string;
  state: 'failed' | 'ok';
  ended_at: string;
  note: string | null;
  resolved_at: string | null;
  backup_plans: { db_vault: { name: string } };
}

export const BACKUPS = 'backups';
export const TROUBLE_COLUMNS = 'id, plan_id, user_id, state, ended_at, note, resolved_at, backup_plans(db_vault(name))';

/** The form in which alerts know incidents. A plan that fails every night is told once, until it works again. */
export const asTrouble = (row: TroubleRow): IncidentRow => ({
  id: row.id,
  user_id: row.user_id,
  connection_id: null,
  timestamp: row.ended_at,
  status: row.resolved_at ? 'RESOLVED' : 'ACTIVE',
  event: row,
  metadata: {
    source: BACKUPS,
    runId: row.id,
    group: row.plan_id,
    // A file that is wrong is news also after a night without any
    sha: row.state === 'failed' ? null : 'broken',
    name: row.backup_plans.db_vault.name,
    detectedAt: row.ended_at,
    diagnosis: { kind: BACKUPS, readInMs: 0 },
    ...(row.resolved_at && { fixed: { at: row.resolved_at, how: WORKS_AGAIN } }),
  },
});
