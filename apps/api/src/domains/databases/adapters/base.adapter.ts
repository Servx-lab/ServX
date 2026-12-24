/**
 * Central contract for all database provider adapters.
 * Adapters only read: everything they run must leave the user's database unchanged.
 */

export interface AdapterDatabase {
  name: string;
  sizeOnDisk?: number;
  /** The one the saved address names: it opens first. */
  isDefault?: boolean;
}

export interface AdapterTable {
  name: string;
  /** An estimate from the server's own statistics: counting a large table takes minutes. */
  rowCount?: number;
  type?: string; // "table", "view", "collection", "key"
}

export interface TableList {
  tables: AdapterTable[];
  /** There are more than were read. */
  truncated?: boolean;
}

export interface RowQuery {
  limit: number;
  offset: number;
  sort?: { column: string; descending: boolean };
  /** Rows whose column contains this text; equals it where the database cannot search inside a value. */
  filter?: { column: string; text: string };
}

export interface AdapterColumn {
  name: string;
  type?: string;
  /** Part of the primary key. */
  key?: boolean;
}

export interface RowPage {
  rows: Record<string, unknown>[];
  columns: AdapterColumn[];
  hasMore: boolean;
  /** False where the order is given by the data itself, such as a Redis list. */
  searchable: boolean;
  /** Shown next to the name, e.g. when a Redis key expires. */
  note?: string;
}

export interface DbStats {
  version?: string;
  uptime?: number;          // seconds
  totalConnections?: number;
  memoryUsedBytes?: number;
  storageUsedBytes?: number;
  queryCount?: number;
  extra?: Record<string, unknown>;
}

export interface IDbAdapter {
  /** Databases, schemas or logical partitions. Services with only one return a single entry. */
  listDatabases(): Promise<AdapterDatabase[]>;

  /** Tables, collections or keys. `search` narrows them where there can be too many to list. */
  listTables(dbName: string, search?: string): Promise<TableList>;

  queryRows(dbName: string, table: string, query: RowQuery): Promise<RowPage>;

  /** Throws on any failure. Resolves to whether the connection is encrypted. */
  ping(): Promise<{ encrypted: boolean }>;

  getStats(): Promise<DbStats>;

  /** Frees what the adapter keeps open between calls. */
  close?(): Promise<void>;
}
