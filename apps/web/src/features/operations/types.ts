export type VerificationStatus = 'PENDING' | 'AUTH_OK' | 'ENV_OK' | 'VERIFIED';

/** The maintenance switch of one repository. */
export interface MaintenanceSwitch {
  github_repo_id: string;
  github_repo_full_name: string;
  servx_pin: string;
  is_maintenance: boolean;
  verification_status: VerificationStatus;
  created_at: string;
  maintenance_changed_at: string | null;
  maintenance_changed_by: string | null;
  /** Sites that asked for the state, with the time of the last question. */
  seen_origins: Record<string, string>;
  /** Belongs to the team owner, who lets this user flip it. */
  shared?: boolean;
}

export type RemoteTask = 'backup-db' | 'clear-redis' | 'sync-github';

export interface TaskBody {
  task: RemoteTask;
  targetId: string;
}

export interface TaskAssessment {
  impactLevel: 'low' | 'medium' | 'high';
  description: string;
}

export interface TaskResult {
  message: string;
  /** Link to a file the task made. */
  download?: string;
}

export interface Incident {
  id: string;
  timestamp: string;
  path: string;
  method: string;
  error_message: string;
  error_stack: string;
  error_code: number;
  diagnosis: string;
  suggested_fix: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
  cached: boolean;
}
