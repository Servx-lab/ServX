import type { IncidentRow } from '../automedic/incidents';
import { WORKS_AGAIN } from '../automedic/incidents';
import type { Severity } from './osv';

/** Where a package with a hole is installed. */
export interface Installed {
  version: string;
  file: string;
  dev: boolean;
  direct?: boolean;
  via?: string;
  /** The version to go to, and how many holes it leaves because nobody closed them yet. */
  upgrade: string | null;
  left: number;
}

/** A row of package_findings. */
export interface Finding {
  id: string;
  watch_id: string;
  user_id: string;
  ecosystem: string;
  package: string;
  report: string;
  names: string[];
  summary: string;
  severity: Severity;
  malware: boolean;
  dev: boolean;
  installed: Installed[];
  found_at: string;
  news_at: string | null;
  hidden_at: string | null;
  ended_at: string | null;
}

export type NewsRow = Pick<Finding, 'watch_id' | 'user_id' | 'package' | 'summary' | 'severity' | 'malware' | 'installed' | 'hidden_at' | 'ended_at'> & { news_at: string; package_watches: { repo: string } };

export const PACKAGES = 'packages';
export const NEWS_COLUMNS = 'watch_id, user_id, package, summary, severity, malware, installed, news_at, hidden_at, ended_at, package_watches(repo)';

/** What one check found in one repository, in the form in which alerts know incidents. */
export function asIncidents(rows: NewsRow[]): IncidentRow[] {
  const checks = new Map<string, NewsRow[]>();
  for (const row of rows) {
    const id = `${row.watch_id}-${Date.parse(row.news_at)}`;
    checks.set(id, [...(checks.get(id) ?? []), row]);
  }
  return [...checks].map(([id, found]) => {
    const [{ user_id, news_at, package_watches }] = found;
    const over = found.every((f) => f.ended_at || f.hidden_at);
    const at = found.map((f) => f.ended_at ?? f.hidden_at ?? '').sort().pop()!;
    return {
      id,
      user_id,
      connection_id: null,
      timestamp: news_at,
      status: over ? 'RESOLVED' : 'ACTIVE',
      event: found,
      metadata: {
        source: PACKAGES,
        runId: id,
        group: id,
        sha: null,
        name: package_watches.repo.split('/').pop()!,
        detectedAt: news_at,
        diagnosis: { kind: PACKAGES, readInMs: 0 },
        ...(over && { fixed: { at, how: found.every((f) => f.ended_at) ? WORKS_AGAIN : 'You hid it.' } }),
      },
    };
  });
}
