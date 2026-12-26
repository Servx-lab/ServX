export interface CommitInfo {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
  /** Whether this commit changed the file the error is in. */
  touchedFile?: boolean;
}

/** A failed deployment or pipeline run. */
export interface Incident {
  id: string;
  /** The hosting account it happened in; none for GitHub. */
  connection_id?: string | null;
  timestamp: string;
  /** "github - servx › Production" */
  path: string;
  error_message: string;
  /** The lines of the log around the cause. */
  error_stack: string | null;
  diagnosis: string | null;
  suggested_fix: string | null;
  severity: string;
  status: 'ACTIVE' | 'RESOLVED';
  metadata: {
    source?: string;
    name?: string;
    serviceId?: string;
    production?: boolean;
    repo?: string | null;
    branch?: string | null;
    url?: string | null;
    detectedAt?: string;
    commit?: CommitInfo;
    suspect?: CommitInfo;
    changedFiles?: string[];
    diagnosis?: { kind: string; file?: string; line?: number; fileUrl?: string; step?: string; note?: string };
    fixed?: { at: string; how: string; byUser?: boolean; sha?: string | null; url?: string | null };
  };
}

export interface WatchStatus {
  github:
    | { connected: false; instant: boolean }
    | {
        connected: true;
        instant: boolean;
        login?: string;
        /** Whether the ServX app is installed anywhere, which private repositories need. */
        installed: boolean;
        installUrl: string | null;
        accounts: { name: string; allRepositories: boolean; url: string; missing: { name: string; why: string }[] }[];
        /** null until the server has checked for the first time. */
        watch: { checkedAt?: string; repos: string[]; refused: { repo: string; part: string; reason: string }[]; error?: string } | null;
      };
  hosting: { id: string; name: string; provider: string; instant: boolean }[];
}
