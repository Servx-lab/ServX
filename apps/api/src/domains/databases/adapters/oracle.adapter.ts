/**
 * Oracle Database, using `oracledb` in thin mode: no Oracle Instant Client needed.
 */

import { NotFoundError, ValidationError } from '@servx/errors';

import { databaseAddress } from '../../../utils/publicNetwork';
import type { AdapterColumn, AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { assertColumns, CONNECT_TIMEOUT_MS, likePattern, QUERY_TIMEOUT_MS, toPage } from './shared';

const MAX_TABLES = 2000;
/** A cut text and its note have to fit in 4000 bytes, with up to 4 bytes per character. */
const MAX_CLOB = 900;

/** Oracle has no way to write a double quote inside a name. */
const quote = (name: string) => {
  if (name.includes('"')) throw new ValidationError(`"${name}" is not a valid Oracle name.`);
  return `"${name}"`;
};

/** Dates and intervals as stored: the driver would turn them into UTC, and a search has to match what the page shows. */
function asText({ name, type = '' }: AdapterColumn): string | null {
  const c = `t.${quote(name)}`;
  if (type === 'DATE') return `TO_CHAR(${c}, 'YYYY-MM-DD HH24:MI:SS')`;
  if (type.startsWith('TIMESTAMP')) return `TO_CHAR(${c}, 'YYYY-MM-DD HH24:MI:SS.FF${type.endsWith('ZONE') ? ' TZH:TZM' : ''}')`;
  if (type.startsWith('INTERVAL')) return `TO_CHAR(${c})`;
  return null;
}

/** Reads one column. Large objects are cut by the database. */
function selectColumn(column: AdapterColumn): string {
  const { name, type } = column;
  const c = `t.${quote(name)}`;
  const as = ` AS ${quote(name)}`;
  if (type === 'BLOB') return `CASE WHEN ${c} IS NULL THEN NULL ELSE '(' || DBMS_LOB.GETLENGTH(${c}) || ' bytes)' END${as}`;
  if (type === 'CLOB' || type === 'NCLOB') {
    const start = `DBMS_LOB.SUBSTR(${c}, ${MAX_CLOB}, 1)`;
    return `CASE WHEN LENGTH(${c}) > ${MAX_CLOB} THEN ${start} || '… (' || LENGTH(${c}) || ' characters)' ELSE ${start} END${as}`;
  }
  return `${asText(column) ?? c}${as}`;
}

/** The text a search looks in. */
function searchable(column: AdapterColumn): string {
  const c = `t.${quote(column.name)}`;
  return asText(column) ?? (/CLOB|CHAR/.test(column.type ?? '') ? c : `TO_CHAR(${c})`);
}

export class OracleAdapter implements IDbAdapter {
  private readonly config: { host: string; port: string; serviceName: string; username: string; password: string };

  constructor(config: Record<string, unknown>) {
    const read = (key: string) => String(config[key] ?? '').trim();
    this.config = {
      host: read('host'),
      port: read('port') || '1521',
      serviceName: read('serviceName'),
      username: read('username'),
      password: String(config.password ?? ''),
    };
    if (!this.config.host || !this.config.serviceName || !this.config.username || !this.config.password) {
      throw new ValidationError('Oracle needs a host, service name, user name and password.');
    }
    // Together they form the connect string, where other characters have a meaning
    if (!/^[\w.-]+$/.test(this.config.host) || !/^\d+$/.test(this.config.port) || !/^[\w.$#-]+$/.test(this.config.serviceName)) {
      throw new ValidationError('Check the host, port and service name: they hold characters that Oracle does not allow.');
    }
  }

  private async withConnection<T>(fn: (select: (sql: string, binds?: Record<string, string>) => Promise<any[]>) => Promise<T>): Promise<T> {
    // Loaded on first use: most servers never open an Oracle database
    const oracledb = require('oracledb');
    const host = await databaseAddress(this.config.host);
    const conn = await oracledb.getConnection({
      user: this.config.username,
      password: this.config.password,
      connectString: `${host}:${this.config.port}/${this.config.serviceName}`,
      connectTimeout: CONNECT_TIMEOUT_MS / 1000,
      transportConnectTimeout: CONNECT_TIMEOUT_MS / 1000,
    });
    try {
      conn.callTimeout = QUERY_TIMEOUT_MS;
      const select = async (sql: string, binds: Record<string, string> = {}) =>
        (await conn.execute(sql, binds, {
          outFormat: oracledb.OUT_FORMAT_OBJECT,
          // Large numbers lose digits as a JavaScript number
          fetchTypeHandler: (column: any) => (column.dbType === oracledb.DB_TYPE_NUMBER ? { type: oracledb.STRING } : undefined),
        })).rows ?? [];
      await conn.execute('SET TRANSACTION READ ONLY');
      return await fn(select);
    } finally {
      conn.close({ drop: true }).catch(() => undefined);
    }
  }

  /** In Oracle every user owns one schema; that is what is listed. */
  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.withConnection(async (select) => {
      const rows = await select(
        `SELECT username AS "name" FROM all_users WHERE oracle_maintained = 'N' OR username = USER
         ORDER BY CASE WHEN username = USER THEN 0 ELSE 1 END, username`
      );
      return rows.map((r) => ({ name: r.name }));
    });
  }

  async listTables(dbName: string, search = ''): Promise<TableList> {
    return this.withConnection(async (select) => {
      const rows = await select(
        `SELECT * FROM (
           SELECT table_name AS "name", 'table' AS "type", num_rows AS "estimate" FROM all_tables WHERE owner = :owner
           UNION ALL
           SELECT view_name, 'view', NULL FROM all_views WHERE owner = :owner
         ) WHERE LOWER("name") LIKE LOWER(:search) ESCAPE '|'
         ORDER BY "name" FETCH FIRST ${MAX_TABLES + 1} ROWS ONLY`,
        { owner: dbName, search: likePattern(search) }
      );
      return {
        tables: rows.slice(0, MAX_TABLES).map((r) => ({ name: r.name, type: r.type, ...(r.estimate === null ? {} : { rowCount: Number(r.estimate) }) })),
        truncated: rows.length > MAX_TABLES,
      };
    });
  }

  async queryRows(dbName: string, table: string, query: RowQuery): Promise<RowPage> {
    return this.withConnection(async (select) => {
      const found = await select(
        `SELECT c.column_name AS "name", c.data_type AS "type",
                (SELECT COUNT(*) FROM all_constraints k JOIN all_cons_columns kc ON kc.owner = k.owner AND kc.constraint_name = k.constraint_name
                 WHERE k.owner = c.owner AND k.table_name = c.table_name AND k.constraint_type = 'P' AND kc.column_name = c.column_name) AS "key"
         FROM all_tab_columns c WHERE c.owner = :owner AND c.table_name = :name ORDER BY c.column_id`,
        { owner: dbName, name: table }
      );
      if (!found.length) throw new NotFoundError(`"${table}" no longer exists in this schema.`);
      const columns: AdapterColumn[] = found.map((r) => ({ name: r.name, type: r.type, key: Number(r.key) > 0 }));
      assertColumns(columns, query);

      let sql = `SELECT ${columns.map(selectColumn).join(', ')} FROM ${quote(dbName)}.${quote(table)} t`;
      const filtered = columns.find((c) => c.name === query.filter?.column);
      if (filtered) sql += ` WHERE LOWER(${searchable(filtered)}) LIKE LOWER(:search) ESCAPE '|'`;
      const order = columns.filter((c) => c.key && c.name !== query.sort?.column).map((c) => `t.${quote(c.name)}`);
      if (query.sort) order.unshift(`t.${quote(query.sort.column)}${query.sort.descending ? ' DESC' : ''}`);
      if (order.length) sql += ` ORDER BY ${order.join(', ')}`;
      sql += ` OFFSET ${query.offset} ROWS FETCH NEXT ${query.limit + 1} ROWS ONLY`;
      return toPage(await select(sql, query.filter && filtered ? { search: likePattern(query.filter.text) } : {}), query, columns);
    });
  }

  async ping(): Promise<{ encrypted: boolean }> {
    await this.withConnection((select) => select('SELECT 1 FROM DUAL'));
    return { encrypted: false };
  }

  async getStats(): Promise<DbStats> {
    return this.withConnection(async (select) => {
      const [row] = await select(`SELECT version AS "version" FROM product_component_version WHERE ROWNUM = 1`);
      return { version: row?.version };
    });
  }
}
