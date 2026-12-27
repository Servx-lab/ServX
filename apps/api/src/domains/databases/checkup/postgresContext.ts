/** What every question to a PostgreSQL database needs: the connection, its version, and which tables are the user's own. */

import type { Client } from 'pg';

import type { Check } from './check';
import type { Index } from './indexes';

/** Below this many rows, reading the whole table is as fast as an index. */
export const LARGE_TABLE = 10_000;

/** Belongs to Supabase itself: its users cannot change it. */
const SUPABASE_SCHEMAS = [
  'auth', 'cron', 'extensions', 'graphql', 'graphql_public', 'net', 'pgbouncer', 'pgmq', 'pgsodium', 'pgsodium_masks',
  'realtime', 'storage', 'supabase_functions', 'supabase_migrations', 'vault',
];

/** Tables and indexes of the user: not those of the server, of an extension or of the provider. $1 are the schemas to leave out. */
export const MINE = (table: string, schema: string) => `
  ${schema}.nspname !~ '^(pg_|_timescaledb_)' AND ${schema}.nspname <> 'information_schema' AND ${schema}.nspname <> ALL ($1)
  AND NOT EXISTS (SELECT FROM pg_depend x WHERE x.classid = 'pg_class'::regclass AND x.objid = ${table}.oid AND x.deptype = 'e')`;

/** The name as the page shows it elsewhere, and as SQL needs it. */
export const NAMED = (table: string, schema: string) => `
  CASE ${schema}.nspname WHEN 'public' THEN ${table}.relname::text ELSE ${schema}.nspname || '.' || ${table}.relname END AS name,
  format('%I.%I', ${schema}.nspname, ${table}.relname) AS sql`;

export interface PgIndex extends Index {
  sql: string;
  columns: string[];
  bytes: number;
  scans: number;
  valid: boolean;
  /** Part of an index over a partitioned table, or that index itself. */
  partitioned: boolean;
  /** Is in the way of nothing: no rows left out but empty ones. */
  full: boolean;
  building: boolean;
}

export interface ForeignKey {
  name: string;
  sql: string;
  constraint: string;
  columns: string[];
  other: string;
  rows: number;
  partitioned: boolean;
}

export interface PgContext {
  client: Client;
  /** Such as 160004. */
  version: number;
  /** The signed-in user as SQL needs the name. */
  me: string;
  hidden: string[];
  supabase: boolean;
  replica: boolean;
  /** How long the counters of this database have been running, in seconds; null when nobody knows. */
  counted: number | null;
  rows<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  indexes(): Promise<PgIndex[]>;
  foreignKeys(): Promise<ForeignKey[]>;
}

export type PgCheck = Check<PgContext>;

const once = <T>(work: () => Promise<T>) => {
  let result: Promise<T> | undefined;
  // A failed answer is asked for again: the next check may still get it
  return () => (result ??= work().catch((err) => { result = undefined; throw err; }));
};

export async function openContext(client: Client): Promise<PgContext> {
  const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> => (await client.query(sql, params)).rows;
  const [server] = await rows<any>(
    `SELECT current_setting('server_version_num')::int AS version, quote_ident(current_user) AS me, pg_is_in_recovery() AS replica,
            (SELECT count(*) = 3 FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')) AS supabase,
            (SELECT extract(epoch FROM now() - stats_reset)::float8 FROM pg_stat_database WHERE datname = current_database()) AS counted`
  );
  const hidden: string[] = server.supabase ? SUPABASE_SCHEMAS : [];
  return {
    client,
    ...server,
    hidden,
    rows,
    indexes: once(() => rows<PgIndex>(
      `SELECT CASE n.nspname WHEN 'public' THEN t.relname::text ELSE n.nspname || '.' || t.relname END AS table, i.relname::text AS name,
              format('%I.%I', n.nspname, i.relname) AS sql,
              to_json(ARRAY(SELECT concat_ws(' ', pg_get_indexdef(i.oid, k, false), x.indclass[k - 1], x.indcollation[k - 1], x.indoption[k - 1])
                    FROM generate_series(1, x.indnkeyatts) k)) AS keys,
              to_json(ARRAY(SELECT pg_get_indexdef(i.oid, k, false) FROM generate_series(x.indnkeyatts + 1, x.indnatts) k)) AS extra,
              to_json(ARRAY(SELECT a.attname::text FROM generate_series(1, x.indnkeyatts) k
                    LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = x.indkey[k - 1] ORDER BY k)) AS columns,
              x.indisunique AS unique, x.indisvalid AS valid, m.amname = 'btree' AS sorted,
              x.indisprimary OR x.indisreplident OR x.indisexclusion OR EXISTS (SELECT FROM pg_constraint c WHERE c.conindid = i.oid) AS bound,
              concat_ws(' ', m.amname, pg_get_expr(x.indpred, x.indrelid)) AS scope,
              x.indpred IS NULL OR pg_get_expr(x.indpred, x.indrelid) ~ '^\\(\\S+ IS NOT NULL\\)$' AS full,
              i.relispartition OR i.relkind = 'I' AS partitioned,
              pg_relation_size(i.oid)::float8 AS bytes, coalesce(s.idx_scan, 0)::float8 AS scans,
              EXISTS (SELECT FROM pg_locks l WHERE l.relation = i.oid AND l.mode = 'ShareUpdateExclusiveLock') AS building
       FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_am m ON m.oid = i.relam
       LEFT JOIN pg_stat_user_indexes s ON s.indexrelid = i.oid
       WHERE t.relkind IN ('r', 'p', 'm') AND ${MINE('t', 'n')}
       ORDER BY 1, 2`,
      [hidden]
    )),
    foreignKeys: once(() => rows<ForeignKey>(
      `SELECT ${NAMED('t', 'n')}, c.conname::text AS constraint, regexp_replace(c.confrelid::regclass::text, '^public\\.', '') AS other, t.relkind = 'p' AS partitioned,
              to_json(ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(num, place)
                    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.num ORDER BY k.place)) AS columns,
              greatest(t.reltuples, s.n_live_tup, 0)::float8 AS rows
       FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
       LEFT JOIN pg_stat_user_tables s ON s.relid = t.oid
       WHERE c.contype = 'f' AND c.conparentid = 0 AND ${MINE('t', 'n')}
       ORDER BY 1, 3`,
      [hidden]
    )),
  };
}
