export type { DatabaseType } from '@servx/types';

// ── API response types ──────────────────────────────────────────────────────

export interface ConnectionListItem {
  _id: string;
  name: string;
  provider: string;
  status: 'connected' | 'error' | 'pending';
  isActive: boolean;
  avatarUrl?: string;
  alias?: string;
  createdAt?: string;
  updatedAt?: string;
  /** A team owner's connection shared with this user: read only for them */
  shared?: boolean;
}

export interface DbInfo {
  name: string;
  sizeOnDisk?: number;
  /** The one the saved address names */
  isDefault?: boolean;
}

export interface TableInfo {
  name: string;
  type?: string;
  /** The database's own estimate */
  rowCount?: number;
}

export interface TableList {
  tables: TableInfo[];
  /** The database holds more than were listed */
  truncated: boolean;
}

export interface Column {
  name: string;
  type?: string;
  key?: boolean;
}

export type Row = Record<string, unknown>;

export interface RowPage {
  rows: Row[];
  columns: Column[];
  hasMore: boolean;
  /** Whether this data can be sorted and filtered */
  searchable: boolean;
  note?: string;
}

export interface RowQuery {
  offset: number;
  sort?: { column: string; descending: boolean };
  filter?: { column: string; text: string };
}

export interface DbStats {
  version?: string;
  uptime?: number;
  totalConnections?: number;
  memoryUsedBytes?: number;
  storageUsedBytes?: number;
  queryCount?: number;
  extra?: { note?: string };
}

export interface TestResult {
  ok: boolean;
  encrypted?: boolean;
  latencyMs?: number;
  message?: string;
}

export type Level = 'serious' | 'warning' | 'tip';
export type Area = 'access' | 'speed' | 'space' | 'safety';

export interface FindingItem {
  /** The table, index or query it is about */
  target: string;
  detail: string;
  level: Level;
  /** The command that changes it; ServX never runs it */
  fix?: string;
  caution?: string;
}

export interface Finding {
  id: string;
  area: Area;
  title: string;
  why: string;
  level: Level;
  items: FindingItem[];
  /** Found, but not in the list */
  more: number;
}

export interface CheckupResult {
  findings: Finding[];
  /** What was looked at and is in order */
  fine: string[];
  notChecked: { title: string; reason: string; fix?: string }[];
}
