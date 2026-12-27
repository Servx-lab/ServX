/**
 * Speed, space and safety of a PostgreSQL database. The questions only read the catalog and the counters the server
 * keeps itself. Several follow Supabase's Splinter (https://github.com/supabase/splinter, PostgreSQL License) and
 * PgHero (https://github.com/ankane/pghero, MIT).
 */

import { count, duration, NotChecked, percent, size, type Item } from './check';
import { needless } from './indexes';
import { LARGE_TABLE, MINE, NAMED, type ForeignKey, type PgCheck, type PgContext, type PgIndex } from './postgresContext';

const DAY = 86_400;
const MB = 1024 ** 2;

/** An index helps a foreign key when its first columns are those of the key, in any order. */
export function supports(index: Pick<PgIndex, 'table' | 'columns' | 'full' | 'valid'>, key: Pick<ForeignKey, 'name' | 'columns'>): boolean {
  if (!index.valid || !index.full || index.table !== key.name) return false;
  const first = index.columns.slice(0, key.columns.length);
  return key.columns.every((column) => first.includes(column));
}

const identifier = (name: string) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);
const needsHistory = ({ replica, counted }: PgContext, days: number) => {
  if (replica) throw new NotChecked('This is a read-only copy. Ask the main database: it counts for itself.');
  if (counted !== null && counted < days * DAY) {
    throw new NotChecked(`The database has only been counting for ${duration(counted)}. After ${days} days the answer can be trusted.`);
  }
};
const WITHOUT_BLOCKING = 'Run it alone, not together with other commands: it works while the table is in use, but not inside a transaction.';

// ─── Speed ───────────────────────────────────────────────────────────────────

const foreignKeys: PgCheck = {
  id: 'foreign-key-index',
  area: 'speed',
  title: 'Foreign keys without an index',
  fine: 'Every foreign key has an index',
  why: 'When a row is deleted or its key changes, the database looks for rows that point to it. Without an index it reads the whole table each time, and so do many joins.',
  async run(db) {
    const indexes = await db.indexes();
    return (await db.foreignKeys())
      .filter((key) => !indexes.some((index) => supports(index, key)))
      .map((key): Item => ({
        target: key.name,
        detail: `${key.columns.join(', ')} points to ${key.other}. The table has ${count(key.rows, 'row')}.`,
        level: key.rows >= LARGE_TABLE ? 'warning' : 'tip',
        fix: `CREATE INDEX ${key.partitioned ? '' : 'CONCURRENTLY '}ON ${key.sql} (${key.columns.map(identifier).join(', ')});`,
        caution: key.partitioned ? 'The table cannot be written to while the index is built.' : WITHOUT_BLOCKING,
      }));
  },
};

const wholeReads: PgCheck = {
  id: 'whole-table-reads',
  area: 'speed',
  title: 'Large tables that are read from start to end',
  fine: 'No large table is read from start to end again and again',
  why: 'A query that finds no fitting index reads every row. That gets slower with every row that is added. The slow queries show which column is searched. Backups read whole tables too and count here.',
  async run(db) {
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, s.seq_tup_read::float8 / s.n_live_tup AS times, coalesce(s.idx_scan, 0)::float8 AS indexed, s.n_live_tup::float8 AS rows
       FROM pg_stat_user_tables s JOIN pg_class t ON t.oid = s.relid JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE s.n_live_tup >= ${LARGE_TABLE} AND s.seq_tup_read / s.n_live_tup >= 100 AND ${MINE('t', 'n')}
       ORDER BY s.seq_tup_read DESC`,
      [db.hidden]
    );
    // Counted by rows and not by scans: several workers can share one, and one can stop early
    return found.map((t): Item => ({
      target: t.name,
      detail: `All ${count(t.rows, 'row')} were read about ${count(t.times, 'time')}. An index was used ${count(t.indexed, 'time')}.`,
      level: t.times >= 1000 ? 'warning' : 'tip',
    }));
  },
};

// ─── Space ───────────────────────────────────────────────────────────────────

const doubled: PgCheck = {
  id: 'needless-index',
  area: 'space',
  title: 'Indexes that another one makes needless',
  fine: 'No index is there twice',
  why: 'Every index takes space and is written to with every change of the table. One whose columns are the first columns of another index brings nothing.',
  async run(db) {
    const indexes = (await db.indexes()).filter((i) => i.valid && !i.partitioned);
    return needless(indexes).map(({ index, keep }): Item => ({
      target: index.name,
      detail: `On ${index.table} (${index.columns.map((c) => c ?? 'expression').join(', ')}), ${size(index.bytes)}. ${keep.name} (${keep.columns.map((c) => c ?? 'expression').join(', ')}) does the same.`,
      level: index.bytes >= 100 * MB ? 'warning' : 'tip',
      fix: `DROP INDEX CONCURRENTLY ${index.sql};`,
      caution: WITHOUT_BLOCKING,
    }));
  },
};

const unused: PgCheck = {
  id: 'unused-index',
  area: 'space',
  title: 'Indexes nobody uses',
  fine: 'Every larger index is used',
  why: 'They take space and slow down every change of the table. If you read from a copy of this database, look there as well: each server counts only its own queries.',
  async run(db) {
    needsHistory(db, 7);
    const indexes = await db.indexes();
    const keys = await db.foreignKeys();
    const twice = new Set(needless(indexes.filter((i) => i.valid && !i.partitioned)).map(({ index }) => index));
    return indexes
      .filter((i) => i.scans === 0 && i.bytes >= MB && i.valid && !i.unique && !i.bound && !i.partitioned && !twice.has(i))
      // Deleting rows elsewhere needs it, even if that has not happened yet
      .filter((i) => !keys.some((key) => supports(i, key) && !indexes.some((other) => other !== i && supports(other, key))))
      .sort((a, b) => b.bytes - a.bytes)
      .map((i): Item => ({
        target: i.name,
        detail: `On ${i.table}, ${size(i.bytes)}. ${db.counted === null ? 'Not used since the database began to count' : `Not used in ${duration(db.counted)}`}.`,
        level: i.bytes >= 100 * MB ? 'warning' : 'tip',
        fix: `DROP INDEX CONCURRENTLY ${i.sql};`,
        caution: `Something that runs once a month or year may still need it. ${WITHOUT_BLOCKING}`,
      }));
  },
};

const deadRows: PgCheck = {
  id: 'dead-rows',
  area: 'space',
  title: 'Tables full of deleted rows',
  fine: 'Deleted rows are cleaned away in time',
  why: 'PostgreSQL keeps old versions of changed and deleted rows until it cleans up. When that does not keep pace, the table grows and every query reads through the leftovers.',
  async run(db) {
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, s.n_dead_tup::float8 AS dead, s.n_live_tup::float8 AS live,
              extract(epoch FROM now() - greatest(s.last_vacuum, s.last_autovacuum))::float8 AS cleaned
       FROM pg_stat_user_tables s JOIN pg_class t ON t.oid = s.relid JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE s.n_dead_tup >= 10000 AND s.n_dead_tup > s.n_live_tup * 0.4 AND ${MINE('t', 'n')} ORDER BY s.n_dead_tup DESC`,
      [db.hidden]
    );
    return found.map((t): Item => ({
      target: t.name,
      detail: `${count(t.dead, 'leftover')} beside ${count(t.live, 'row')}. ${t.cleaned === null ? 'Not cleaned since the database began to count' : `Last cleaned ${duration(t.cleaned)} ago`}.`,
      level: t.dead >= 1_000_000 ? 'warning' : 'tip',
      fix: `VACUUM (ANALYZE) ${t.sql};`,
      caution: 'The table stays in use. If the leftovers come back, something keeps an old transaction open, or the cleaning is switched off.',
    }));
  },
};

const cleaningOff: PgCheck = {
  id: 'cleaning-off',
  area: 'space',
  title: 'Automatic cleaning is switched off',
  fine: 'Automatic cleaning is on',
  why: 'Without it, deleted rows are never removed, tables only grow, and in the end the database stops to protect itself.',
  async run(db) {
    const [server] = await db.rows(`SELECT current_setting('autovacuum') = 'on' AND current_setting('track_counts') = 'on' AS on`);
    const tables = await db.rows(
      `SELECT ${NAMED('t', 'n')} FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE t.relkind = 'r' AND EXISTS (SELECT FROM unnest(t.reloptions) o WHERE lower(o) ~ '^autovacuum_enabled=(false|off|no|0|f|n)$') AND ${MINE('t', 'n')} ORDER BY 1`,
      [db.hidden]
    );
    return [
      ...(server.on ? [] : [{
        target: 'The whole server', detail: 'autovacuum or track_counts is off.', level: 'serious' as const,
        fix: 'ALTER SYSTEM SET autovacuum = on;\nALTER SYSTEM SET track_counts = on;\nSELECT pg_reload_conf();', caution: 'Needs the rights of a superuser. With a hosted database, change it in the settings of the provider.',
      }]),
      ...tables.map((t): Item => ({ target: t.name, detail: 'Switched off for this table.', level: 'warning', fix: `ALTER TABLE ${t.sql} RESET (autovacuum_enabled);` })),
    ];
  },
};

const oldEstimates: PgCheck = {
  id: 'old-statistics',
  area: 'speed',
  title: 'The database knows too little about these tables',
  fine: 'The database knows how its tables are filled',
  why: 'PostgreSQL chooses the way to the rows by a sample of each table. When the sample is missing or old, it can choose a very slow one.',
  async run(db) {
    if (db.replica) return null;
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, s.n_live_tup::float8 AS live, s.n_mod_since_analyze::float8 AS changed, t.reltuples < 0 AS never
       FROM pg_stat_user_tables s JOIN pg_class t ON t.oid = s.relid JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE s.n_live_tup >= ${LARGE_TABLE} AND t.relkind = 'r' AND ${MINE('t', 'n')}
         AND (s.n_mod_since_analyze > s.n_live_tup / 2 OR t.reltuples < 0)
       ORDER BY s.n_live_tup DESC`,
      [db.hidden]
    );
    return found.map((t): Item => ({
      target: t.name,
      detail: t.never ? `${count(t.live, 'row')}, never looked at.` : `${count(t.changed, 'change')} since the last sample, with ${count(t.live, 'row')}.`,
      level: 'tip',
      fix: `ANALYZE ${t.sql};`,
    }));
  },
};

// ─── Safety ──────────────────────────────────────────────────────────────────

const brokenIndexes: PgCheck = {
  id: 'broken-index',
  area: 'safety',
  title: 'Indexes that were never finished',
  fine: 'Every index is complete',
  why: 'Building it broke off. No query uses it, but it is still written to. A rule such as "unique" may not be kept.',
  async run(db) {
    return (await db.indexes()).filter((i) => !i.valid && !i.partitioned && !i.building).map((i): Item => ({
      target: i.name,
      detail: `On ${i.table}, ${size(i.bytes)}.`,
      level: 'warning',
      fix: db.version >= 120_000 ? `REINDEX INDEX CONCURRENTLY ${i.sql};` : `DROP INDEX CONCURRENTLY ${i.sql};`,
      caution: i.unique ? `It fails again while the table holds the same value twice. ${WITHOUT_BLOCKING}` : WITHOUT_BLOCKING,
    }));
  },
};

const noPrimaryKey: PgCheck = {
  id: 'no-primary-key',
  area: 'safety',
  title: 'Tables without a primary key',
  fine: 'Every table has a primary key',
  why: 'A row cannot be named for sure, so the same one can be there twice. Copying changes to another server needs a key as well.',
  async run(db) {
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, greatest(t.reltuples, 0)::float8 AS rows, t.relkind = 'p' AS partitioned,
              EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attname = 'id' AND NOT a.attisdropped) AS has_id,
              (SELECT i.relname::text FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_am m ON m.oid = i.relam
               WHERE x.indrelid = t.oid AND x.indisunique AND x.indisvalid AND x.indpred IS NULL AND x.indexprs IS NULL AND m.amname = 'btree' AND x.indimmediate
                 AND NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conindid = i.oid) AND NOT EXISTS (SELECT FROM unnest(x.indoption) o WHERE o <> 0)
                 AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = ANY (x.indkey) AND NOT a.attnotnull)
               ORDER BY x.indnkeyatts, 1 LIMIT 1) AS ready
       FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE t.relkind IN ('r', 'p') AND NOT t.relispartition AND NOT EXISTS (SELECT FROM pg_index x WHERE x.indrelid = t.oid AND x.indisprimary) AND ${MINE('t', 'n')}
       ORDER BY t.reltuples DESC, 1`,
      [db.hidden]
    );
    return found.map((t): Item => t.partitioned ? {
      target: t.name,
      detail: 'Divided into partitions: its key has to contain the columns it is divided by.',
      level: 'tip',
    } : ({
      target: t.name,
      detail: t.ready ? `${t.ready} can become the key: its values are unique and never empty.` : `About ${count(t.rows, 'row')}.`,
      level: 'tip',
      fix: t.ready
        ? `ALTER TABLE ${t.sql} ADD PRIMARY KEY USING INDEX ${identifier(t.ready)};`
        : `ALTER TABLE ${t.sql} ADD COLUMN ${t.has_id ? 'row_id' : 'id'} bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY;`,
      caution: t.ready ? undefined : 'If a column names each row already, make that one the key instead. This command writes the table anew and locks it meanwhile.',
    }));
  },
};

const numbersRunOut: PgCheck = {
  id: 'numbers-run-out',
  area: 'safety',
  title: 'Counters that are running out of numbers',
  fine: 'All counters have enough numbers left',
  why: 'An "integer" column ends at 2,147,483,647. After that, no new row can be stored.',
  async run(db) {
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, a.attname::text AS column, format('%I', a.attname) AS column_sql, format('%I.%I', q.schemaname, q.sequencename) AS sequence,
              format_type(a.atttypid, NULL) AS type, q.last_value::float8 AS last, has_sequence_privilege(c.oid, 'SELECT, USAGE') AS readable,
              least(q.max_value, CASE a.atttypid WHEN 21 THEN 32767 WHEN 23 THEN 2147483647 ELSE 9223372036854775807 END)::float8 AS max
       FROM pg_sequences q JOIN pg_class c ON c.relname = q.sequencename AND c.relnamespace = to_regnamespace(quote_ident(q.schemaname))
       JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
       JOIN pg_class t ON t.oid = d.refobjid JOIN pg_namespace n ON n.oid = t.relnamespace
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid AND a.atttypid IN (20, 21, 23)
       WHERE q.increment_by > 0 AND NOT q.cycle AND ${MINE('t', 'n')}`,
      [db.hidden]
    );
    const high = found.filter((s) => s.last / s.max >= 0.75);
    if (!high.length && found.some((s) => !s.readable)) {
      throw new NotChecked('This database user may not read all counters.', `GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ${db.me};`);
    }
    return high.sort((a, b) => b.last / b.max - a.last / a.max).map((s): Item => ({
      target: `${s.name}.${s.column}`,
      detail: `At ${s.last.toLocaleString('en-US')} of ${s.max.toLocaleString('en-US')} (${percent(s.last / s.max)}).`,
      level: s.last / s.max >= 0.9 ? 'serious' : 'warning',
      fix: s.type === 'bigint'
        ? `ALTER SEQUENCE ${s.sequence} NO MAXVALUE;`
        : `ALTER TABLE ${s.sql} ALTER COLUMN ${s.column_sql} TYPE bigint;\nALTER SEQUENCE ${s.sequence} AS bigint;`,
      caution: s.type === 'bigint' ? undefined : 'It writes the table anew and locks it meanwhile. Columns in other tables that point to it have to become bigint first.',
    }));
  },
};

const wraparound: PgCheck = {
  id: 'wraparound',
  area: 'safety',
  title: 'Old transactions have to be cleaned up',
  fine: 'Transaction numbers are far from their end',
  why: 'PostgreSQL has about two billion transaction numbers and reuses them after cleaning. If cleaning does not come through, it refuses every change until someone cleans by hand.',
  async run(db) {
    const [{ age, multi }] = await db.rows(`SELECT age(datfrozenxid)::float8 AS age, mxid_age(datminmxid)::float8 AS multi FROM pg_database WHERE datname = current_database()`);
    const used = Math.max(age, multi);
    if (used < 1_000_000_000) return [];
    const tables = await db.rows(
      `SELECT ${NAMED('t', 'n')} FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE t.relkind IN ('r', 'm') AND ${MINE('t', 'n')} ORDER BY greatest(age(t.relfrozenxid), mxid_age(t.relminmxid)) DESC LIMIT 5`,
      [db.hidden]
    );
    return [{
      target: 'This database',
      detail: `${count(used, 'transaction')} since the oldest one that was not cleaned: ${percent(used / 2_147_483_648)} of what there is.`,
      level: used >= 1_600_000_000 ? 'serious' : 'warning',
      fix: tables.map((t) => `VACUUM (FREEZE) ${t.sql};`).join('\n') || 'VACUUM (FREEZE);',
      caution: 'First look for transactions that have been open for long: they keep the cleaning from working.',
    }];
  },
};

const openWork: PgCheck = {
  id: 'open-transactions',
  area: 'safety',
  title: 'Transactions that have been open for long',
  fine: 'No transaction has been open for long',
  why: 'As long as one is open, nothing that was deleted since can be cleaned away, and rows it changed stay locked for everyone else.',
  async run(db) {
    const found = await db.rows(
      `SELECT pid, coalesce(nullif(application_name, ''), 'a program without a name') AS program, usename::text AS who, state, extract(epoch FROM now() - xact_start)::float8 AS seconds
       FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend' AND xact_start < now() - interval '5 minutes' ORDER BY xact_start`
    );
    const prepared = await db.rows(`SELECT gid, extract(epoch FROM now() - prepared)::float8 AS seconds FROM pg_prepared_xacts WHERE database = current_database() AND prepared < now() - interval '1 hour'`);
    if (!found.length && !prepared.length) {
      const [{ hidden }] = await db.rows(`SELECT count(*) FILTER (WHERE backend_type IS NULL)::int AS hidden FROM pg_stat_activity WHERE datname = current_database()`);
      if (hidden) throw new NotChecked('This database user only sees its own connections.', `GRANT pg_read_all_stats TO ${db.me};`);
    }
    return [
      ...found.map((t): Item => ({
        target: `${t.program} (${t.who})`,
        detail: `Open for ${duration(t.seconds)}, ${t.state === 'active' ? 'still working' : 'doing nothing'}.`,
        level: t.seconds >= 3600 ? 'warning' : 'tip',
        fix: `SELECT pg_terminate_backend(${t.pid});`,
        caution: 'This ends the connection, and what it had not finished is undone. Better: find out in the program why it does not finish.',
      })),
      ...prepared.map((t): Item => ({
        target: t.gid,
        detail: `Prepared ${duration(t.seconds)} ago and never finished.`,
        level: 'serious',
        fix: `ROLLBACK PREPARED '${String(t.gid).replace(/'/g, "''")}';`,
        caution: 'What it changed is undone. If another system waits for it, finish it there.',
      })),
    ];
  },
};

const heldLog: PgCheck = {
  id: 'forgotten-copy',
  area: 'safety',
  title: 'A copy that no longer fetches its changes',
  fine: 'No forgotten copy fills the disk',
  why: 'For each registered copy or tool, the database keeps all changes until they are fetched. One that never comes back fills the disk, and then the database stops.',
  async run(db) {
    if (db.replica) return null;
    const found = await db.rows(
      `SELECT slot_name::text AS name, pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)::float8 AS bytes
       FROM pg_replication_slots WHERE NOT active AND restart_lsn IS NOT NULL ORDER BY 2 DESC`
    );
    return found.filter((s) => s.bytes >= 256 * MB).map((s): Item => ({
      target: s.name,
      detail: `Not connected. ${size(s.bytes)} are kept for it.`,
      level: s.bytes >= 5 * 1024 * MB ? 'serious' : 'warning',
      fix: `SELECT pg_drop_replication_slot('${s.name}');`,
      caution: 'The copy or tool then has to start from the beginning. Make sure it is really gone.',
    }));
  },
};

const connections: PgCheck = {
  id: 'connections',
  area: 'safety',
  title: 'Few connections are left',
  fine: 'Enough connections are free',
  why: 'When all are taken, every new visitor gets an error.',
  async run(db) {
    const [{ used, max }] = await db.rows(
      `SELECT (SELECT sum(numbackends) FROM pg_stat_database)::float8 AS used, current_setting('max_connections')::float8 - current_setting('superuser_reserved_connections')::float8 AS max`
    );
    if (used / max < 0.8) return [];
    return [{
      target: 'The whole server',
      detail: `${used} of ${max} are taken. Connect through a pooler (PgBouncer, or "pooled connection" at Supabase and Neon), or let your app keep fewer open.`,
      level: used / max >= 0.95 ? 'serious' : 'warning',
    }];
  },
};

export const SAFETY_CHECKS: PgCheck[] = [numbersRunOut, wraparound, connections, openWork, heldLog, brokenIndexes];
export const TABLE_CHECKS: PgCheck[] = [foreignKeys, wholeReads, oldEstimates, doubled, unused, deadRows, cleaningOff, noPrimaryKey];
