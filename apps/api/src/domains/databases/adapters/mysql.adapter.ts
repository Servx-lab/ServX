/**
 * MySQL and MariaDB. Uses `mysql2`.
 */

import { NotFoundError, ValidationError } from '@servx/errors';
import mysql from 'mysql2/promise';

import { databaseSocket } from '../../../utils/publicNetwork';
import type { AdapterColumn, AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { assertColumns, CONNECT_TIMEOUT_MS, likePattern, MAX_TEXT, parseConnectionUri, QUERY_TIMEOUT_MS, tlsMode, tlsOptions, toPage } from './shared';

const MAX_TABLES = 2000;

const quote = (name: string) => `\`${name.replace(/`/g, '``')}\``;

/** Reads one column, cut by the database so a page of rows cannot fill the memory of the API server. */
function selectColumn({ name, type = '' }: AdapterColumn): string {
  const c = `t.${quote(name)}`;
  const as = ` AS ${quote(name)}`;
  if (/blob|binary/.test(type)) {
    return `CONCAT('0x', LOWER(HEX(LEFT(${c}, 16))), IF(LENGTH(${c}) > 16, '…', ''), ' (', LENGTH(${c}), ' bytes)')${as}`;
  }
  if (/^bit/.test(type)) return `${c} + 0${as}`;
  if (/text|^json/.test(type)) {
    return `IF(CHAR_LENGTH(${c}) > ${MAX_TEXT}, CONCAT(LEFT(${c}, ${MAX_TEXT}), '… (', CHAR_LENGTH(${c}), ' characters)'), ${c})${as}`;
  }
  return `${c}${as}`;
}

export class MySqlAdapter implements IDbAdapter {
  private readonly url: URL;

  constructor(config: Record<string, unknown>) {
    if (!config.connectionUri) throw new ValidationError('MySQL and MariaDB need a connection URI.');
    this.url = parseConnectionUri(config.connectionUri, ['mysql:', 'mariadb:']);
  }

  private async connect(): Promise<{ conn: mysql.Connection; encrypted: boolean }> {
    const { url } = this;
    const mode = tlsMode(url);
    const host = decodeURIComponent(url.hostname).replace(/^\[|\]$/g, '');
    const port = Number(url.port) || 3306;
    const open = async (encrypted: boolean) => {
      const conn = await mysql.createConnection({
        host,
        port,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.slice(1)) || undefined,
        connectTimeout: CONNECT_TIMEOUT_MS,
        ssl: encrypted ? { ...tlsOptions(mode), verifyIdentity: mode === 'verify' } : undefined,
        stream: () => databaseSocket().connect(port, host),
        // Dates and large numbers stay as the database writes them
        dateStrings: true,
        supportBigNumbers: true,
      });
      // Without a listener a connection that drops between two queries would crash the API process
      conn.on('error', (err) => console.warn('[MySqlAdapter]', err.message));
      return { conn, encrypted };
    };
    if (mode === 'off') return open(false);
    try {
      return await open(true);
    } catch (err: any) {
      if (mode === 'prefer' && err.code === 'HANDSHAKE_NO_SSL_SUPPORT') return open(false);
      throw err;
    }
  }

  /** Everything runs in one read-only transaction, so not even a function behind a view can change data. */
  private async read<T>(fn: (select: (sql: string, params?: string[]) => Promise<any[]>) => Promise<T>): Promise<T> {
    const { conn } = await this.connect();
    const select = async (sql: string, params?: string[]) => {
      const options = { sql, timeout: QUERY_TIMEOUT_MS + 3000 };
      // Values travel apart from the statement: `query` would also replace a "?" in the name of a column
      const [rows] = params ? await conn.execute(options, params) : await conn.query(options);
      return rows as any[];
    };
    try {
      // MySQL counts in milliseconds, MariaDB in seconds; each refuses the other's setting
      await select(`SET SESSION max_execution_time = ${QUERY_TIMEOUT_MS}`).catch((err) => {
        if (err.fatal) throw err;
        return select(`SET SESSION max_statement_time = ${QUERY_TIMEOUT_MS / 1000}`).catch((e) => {
          if (e.fatal) throw e;
        });
      });
      await select('START TRANSACTION READ ONLY');
      return await fn(select);
    } finally {
      conn.destroy();
    }
  }

  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.read(async (select) => {
      const rows = await select(
        `SELECT s.schema_name AS name, SUM(t.data_length + t.index_length) + 0e0 AS size
         FROM information_schema.schemata s
         LEFT JOIN information_schema.tables t ON t.table_schema = s.schema_name
         GROUP BY s.schema_name ORDER BY s.schema_name`
      );
      return rows.map((r) => ({ name: r.name, sizeOnDisk: Number(r.size) || 0, isDefault: r.name === decodeURIComponent(this.url.pathname.slice(1)) }));
    });
  }

  async listTables(dbName: string, search = ''): Promise<TableList> {
    return this.read(async (select) => {
      const rows = await select(
        `SELECT table_name AS name, table_type AS type, table_rows AS estimate
         FROM information_schema.tables
         WHERE table_schema = ? AND LOWER(table_name) LIKE LOWER(?) ESCAPE '|'
         ORDER BY table_name LIMIT ${MAX_TABLES + 1}`,
        [dbName, likePattern(search)]
      );
      return {
        tables: rows.slice(0, MAX_TABLES).map((r) => ({
          name: r.name,
          type: /VIEW/.test(r.type) ? 'view' : 'table',
          ...(r.estimate === null || /VIEW/.test(r.type) ? {} : { rowCount: Number(r.estimate) }),
        })),
        truncated: rows.length > MAX_TABLES,
      };
    });
  }

  async queryRows(dbName: string, table: string, query: RowQuery): Promise<RowPage> {
    return this.read(async (select) => {
      const found = await select(
        `SELECT column_name AS name, column_type AS type, column_key AS indexed
         FROM information_schema.columns WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position`,
        [dbName, table]
      );
      if (!found.length) throw new NotFoundError(`"${table}" no longer exists in this database.`);
      const columns: AdapterColumn[] = found.map((r) => ({ name: r.name, type: String(r.type), key: r.indexed === 'PRI' }));
      assertColumns(columns, query);

      let sql = `SELECT ${columns.map(selectColumn).join(', ')} FROM ${quote(dbName)}.${quote(table)} t`;
      if (query.filter) sql += ` WHERE CAST(t.${quote(query.filter.column)} AS CHAR) LIKE ? ESCAPE '|'`;
      const order = columns.filter((c) => c.key && c.name !== query.sort?.column).map((c) => `t.${quote(c.name)}`);
      if (query.sort) order.unshift(`t.${quote(query.sort.column)}${query.sort.descending ? ' DESC' : ''}`);
      // The primary key keeps pages from repeating or skipping rows
      if (order.length) sql += ` ORDER BY ${order.join(', ')}`;
      sql += ` LIMIT ${query.limit + 1} OFFSET ${query.offset}`;

      return toPage(await select(sql, query.filter && [likePattern(query.filter.text)]), query, columns);
    });
  }

  async ping(): Promise<{ encrypted: boolean }> {
    const { conn, encrypted } = await this.connect();
    try {
      await conn.query({ sql: 'SELECT 1', timeout: QUERY_TIMEOUT_MS });
      return { encrypted };
    } finally {
      conn.destroy();
    }
  }

  async getStats(): Promise<DbStats> {
    return this.read(async (select) => {
      const [{ version }] = await select('SELECT VERSION() AS version');
      const rows = await select(`SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime', 'Threads_connected', 'Queries')`);
      const status = Object.fromEntries(rows.map((r) => [r.Variable_name, Number(r.Value)]));
      return { version, uptime: status.Uptime, totalConnections: status.Threads_connected, queryCount: status.Queries };
    });
  }
}
