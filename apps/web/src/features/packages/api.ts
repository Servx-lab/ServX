import apiClient from '@/lib/apiClient';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

/** Where a package with a hole is installed. */
export interface Installed {
  version: string;
  file: string;
  dev: boolean;
  direct?: boolean;
  /** The package of the project that brings it along. */
  via?: string;
  /** The version to go to, and how many holes it leaves because nobody closed them yet. */
  upgrade: string | null;
  left: number;
}

export interface Finding {
  id: string;
  ecosystem: string;
  package: string;
  /** Its id at osv.dev. */
  report: string;
  cve: string | null;
  summary: string;
  severity: Severity;
  malware: boolean;
  dev: boolean;
  installed: Installed[];
  foundAt: string;
  hidden: boolean;
}

export interface LockFile {
  path: string;
  packages: number;
  unpinned?: number;
  problem?: string;
}

export interface Watch {
  id: string;
  repo: string;
  private: boolean;
  checking: boolean;
  checkedAt: string | null;
  files: LockFile[];
  error: string | null;
  findings: Finding[];
}

export interface Packages {
  watches: Watch[];
  limit: number;
}

export const getPackages = async (): Promise<Packages> => (await apiClient.get('/packages')).data;
export const addWatch = async (repo: string): Promise<Watch> => (await apiClient.post('/packages', { repo })).data.watch;
export const checkNow = async (id: string): Promise<void> => void (await apiClient.post(`/packages/${id}/check`));
export const removeWatch = async (id: string): Promise<void> => void (await apiClient.delete(`/packages/${id}`));
export const hideFinding = async ({ id, hidden }: { id: string; hidden: boolean }): Promise<void> => void (await apiClient.patch(`/packages/findings/${id}`, { hidden }));
