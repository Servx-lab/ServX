/**
 * PostgreSQL, and AWS RDS databases that run PostgreSQL. Uses `pg`.
 */

import { NotFoundError, ValidationError } from '@servx/errors';
import { Client } from 'pg';

import { databaseSocket } from '../../../utils/publicNetwork';
import type { AdapterColumn, AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { assertColumns, CONNECT_TIMEOUT_MS, likePattern, MAX_TEXT, parseConnectionUri, QUERY_TIMEOUT_MS, tlsMode, tlsOptions, toPage } from './shared';

const MAX_TABLES = 2000;
/** Larger values are cut by the database, so a page of rows cannot fill the memory of the API server. */
const LARGE = 20_000;

/** The "AWS RDS" form saves separate fields; every other Postgres connection saves a URI. */
export function resolvePostgresUri(config: Record<string, unknown>): string {
  if (typeof config.connectionUri === 'string' && config.connectionUri) return config.connectionUri.trim();

  const { endpoint, port, dbName, username, password } = config as Record<string, string | undefined>;
  if (!endpoint || !username || !password) {
    throw new ValidationError('PostgreSQL needs a connection URI, or an endpoint, user name and password.');
  }
  return `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${endpoint}:${port || 5432}/${encodeURIComponent(dbName || 'postgres')}`;
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

interface Column extends AdapterColumn {
  /** Name of the type behind domains, such as "int4" or "jsonb". */
  base: string;
  category: string;
}

/** Reads one column, cut to a size that fits on a page. */
function selectColumn({ name, base, category }: Column): string {
  const c = `t.${quote(name)}`;
  const as = ` AS ${quote(name)}`;
  if (base === 'bytea') {
    return `'0x' || encode(substring(${c} from 1 for 16), 'hex') || CASE WHEN octet_length(${c}) > 16 THEN '…' ELSE '' END || ' (' || octet_length(${c}) || ' bytes)'${as}`;
  }
  if (base === 'json' || base === 'jsonb') {
    return `CASE WHEN pg_column_size(${c}) > ${LARGE} THEN to_json(left(${c}::text, ${MAX_TEXT}) || '…') ELSE to_json(${c}) END${as}`;
  }
  // Numbers, dates, booleans, enums and ids are small
  if (['N', 'D', 'T', 'B', 'E'].includes(category) || base === 'uuid') return `${c}${as}`;
  return `CASE WHEN pg_column_size(${c}) > ${LARGE} THEN left(${c}::text, ${MAX_TEXT}) || '… (' || pg_column_size(${c}) || ' bytes)' ELSE ${c}::text END${as}`;
}

export class PostgresAdapter implements IDbAdapter {
  private readonly url: URL;

  constructor(config: Record<string, unknown>) {
    this.url = parseConnectionUri(resolvePostgresUri(config), ['postgresql:', 'postgres:']);
  }

  // A Postgres connection is bound to one database, so browsing another one needs its own connection.
  private async connect(dbName?: string): Promise<{ client: Client; encrypted: boolean }> {
    const { url } = this;
    const mode = tlsMode(url);
    const open = async (encrypted: boolean) => {
      const client = new Client({
        host: decodeURIComponent(url.hostname).replace(/^\[|\]$/g, ''),
        port: Number(url.port) || 5432,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: dbName ?? (decodeURIComponent(url.pathname.slice(1)) || decodeURIComponent(url.username) || 'postgres'),
        options: url.searchParams.get('options') ?? undefined,
        application_name: 'ServX',
        connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
        query_timeout: QUERY_TIMEOUT_MS + 3000,
        ssl: encrypted ? tlsOptions(mode) : false,
        stream: () => databaseSocket() as any,
        types: {
          // Dates, money and large numbers stay as the database writes them; the rest is safe as a JSON value
          getTypeParser: ((oid: number) => {
            if (oid === 16) return (v: string) => v === 't';
            if ([21, 23, 26, 700, 701].includes(oid)) return Number;
            if (oid === 114 || oid === 3802) return JSON.parse;
            return (v: string) => v;
          }) as any,
        },
      });
      // Without a listener a connection that drops between two queries would crash the API process
      client.on('error', (err) => console.warn('[PostgresAdapter]', err.message));
      try {
        await client.connect();
      } catch (err) {
        client.end().catch(() => undefined);
        throw err;
      }
      return { client, encrypted };
    };
    if (mode === 'off') return open(false);
    try {
      return await open(true);
    } catch (err: any) {
      if (mode === 'prefer' && /does not support SSL/i.test(err.message)) return open(false);
      throw err;
    }
  }

  /** Everything runs in one read-only transaction, so not even a function behind a view can change data. */
  private async read<T>(fn: (client: Client) => Promise<T>, dbName?: string): Promise<T> {
    const { client } = await this.connect(dbName);
    try {
      await client.query(`BEGIN READ ONLY; SET LOCAL statement_timeout = ${QUERY_TIMEOUT_MS}`);
      return await fn(client);
    } finally {
      client.end().catch(() => undefined);
    }
  }

  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.read(async (client) => {
      const { rows } = await client.query(
        `SELECT datname AS name, pg_database_size(oid)::float8 AS size
         FROM pg_database
         WHERE datallowconn AND NOT datistemplate AND has_database_privilege(oid, 'CONNECT')
         ORDER BY datname`
      );
      return rows.map((r) => ({ name: r.name, sizeOnDisk: r.size, isDefault: r.name === decodeURIComponent(this.url.pathname.slice(1)) }));
    });
  }

  async listTables(dbName: string, search = ''): Promise<TableList> {
    return this.read(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM (
           SELECT CASE n.nspname WHEN 'public' THEN c.relname::text ELSE n.nspname || '.' || c.relname END AS name,
                  n.nspname <> 'public' AS other, c.relkind::text AS kind, c.reltuples::float8 AS estimate
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition
             AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
             AND has_schema_privilege(n.oid, 'USAGE') AND has_any_column_privilege(c.oid, 'SELECT')
         ) found
         WHERE position(lower($1) IN lower(name)) > 0
         ORDER BY other, name LIMIT ${MAX_TABLES + 1}`,
        [search]
      );
      return {
        tables: rows.slice(0, MAX_TABLES).map((r) => ({
          name: r.name,
          type: r.kind === 'v' || r.kind === 'm' ? 'view' : 'table',
          // Below 1 the server has not counted yet
          ...(r.estimate >= 1 ? { rowCount: Math.round(r.estimate) } : {}),
        })),
        truncated: rows.length > MAX_TABLES,
      };
    }, dbName);
  }

  async queryRows(dbName: string, table: string, query: RowQuery): Promise<RowPage> {
    return this.read(async (client) => {
      const { rows: found } = await client.query(
        `SELECT c.oid, n.nspname AS schema, c.relname AS name
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE CASE n.nspname WHEN 'public' THEN c.relname::text ELSE n.nspname || '.' || c.relname END = $1
           AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         ORDER BY n.nspname = 'public' DESC LIMIT 1`,
        [table]
      );
      if (!found.length) throw new NotFoundError(`"${table}" no longer exists in this database.`);
      const { oid, schema, name } = found[0];

      const { rows: columns } = await client.query(
        `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
                coalesce(b.typname, y.typname) AS base, y.typcategory::text AS category,
                coalesce(a.attnum = ANY (i.indkey), false) AS key
         FROM pg_attribute a JOIN pg_type y ON y.oid = a.atttypid
         LEFT JOIN pg_type b ON b.oid = nullif(y.typbasetype, 0)
         LEFT JOIN pg_index i ON i.indrelid = a.attrelid AND i.indisprimary
         WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped
           AND has_column_privilege(a.attrelid, a.attnum, 'SELECT')
         ORDER BY a.attnum`,
        [oid]
      ) as { rows: Column[] };
      assertColumns(columns, query);
      if (!columns.length) return { ...toPage([], query, []), searchable: false };

      const params: string[] = [];
      let sql = `SELECT ${columns.map(selectColumn).join(', ')} FROM ${quote(schema)}.${quote(name)} t`;
      if (query.filter) {
        params.push(likePattern(query.filter.text));
        sql += ` WHERE t.${quote(query.filter.column)}::text ILIKE $1 ESCAPE '|'`;
      }
      const order: string[] = [];
      if (query.sort) {
        const sorted = columns.find((c) => c.name === query.sort!.column)!;
        // These types have no order of their own
        const cast = ['json', 'xml'].includes(sorted.base) || sorted.category === 'G' ? '::text' : '';
        order.push(`t.${quote(sorted.name)}${cast}${query.sort.descending ? ' DESC' : ''}`);
      }
      // The primary key keeps pages from repeating or skipping rows
      order.push(...columns.filter((c) => c.key && c.name !== query.sort?.column).map((c) => `t.${quote(c.name)}`));
      if (order.length) sql += ` ORDER BY ${order.join(', ')}`;
      // Without a key, reading in one process from the start gives the same order every time
      else await client.query('SET LOCAL synchronize_seqscans = off; SET LOCAL max_parallel_workers_per_gather = 0');

      const { rows } = await client.query(`${sql} LIMIT ${query.limit + 1} OFFSET ${query.offset}`, params);
      return toPage(rows, query, columns.map(({ name: n, type, key }) => ({ name: n, type, key })));
    }, dbName);
  }

  async ping(): Promise<{ encrypted: boolean }> {
    const { client, encrypted } = await this.connect();
    try {
      await client.query('SELECT 1');
      return { encrypted };
    } finally {
      client.end().catch(() => undefined);
    }
  }

  async getStats(): Promise<DbStats> {
    return this.read(async (client) => {
      const { rows } = await client.query(
        `SELECT current_setting('server_version') AS version,
                extract(epoch FROM now() - pg_postmaster_start_time())::float8 AS uptime,
                (SELECT sum(numbackends) FROM pg_stat_database)::float8 AS connections,
                pg_database_size(current_database())::float8 AS size`
      );
      const [r] = rows;
      return { version: r.version.split(' ')[0], uptime: Math.round(r.uptime), totalConnections: r.connections, storageUsedBytes: r.size };
    });
  }
}
