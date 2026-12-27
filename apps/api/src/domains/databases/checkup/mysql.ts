/** The questions for MySQL and MariaDB. They only read information_schema and performance_schema. */

import type { MySqlAdapter } from '../adapters/mysql.adapter';
import { ConnectionLost, count, duration, NotChecked, percent, runChecks, size, type Check, type CheckUp, type Item } from './check';
import { needless, type Index } from './indexes';

const BUDGET_MS = 24_000;
const QUESTION_MS = 8_000;
const DAY = 86_400;
const MB = 1024 ** 2;
const LARGE_TABLE = 10_000;
const MIN_CALLS = 20;
const MIN_MS = 20;

export interface MyIndex extends Index {
  columns: string[];
}

export interface MyContext {
  database: string;
  mariadb: boolean;
  /** Seconds since the server started: from then on it counts. */
  uptime: number;
  /** Whether the server counts what is used, and this user may see it. */
  measured: 'yes' | 'no' | 'hidden';
  /** The signed-in user as SQL needs the name. */
  me: string;
  select(sql: string, params?: string[]): Promise<any[]>;
  indexes(): Promise<MyIndex[]>;
}

export type MyCheck = Check<MyContext>;

const quote = (name: string) => `\`${name.replace(/`/g, '``')}\``;

function needsCounting({ measured, mariadb, me }: MyContext): void {
  if (measured === 'yes') return;
  if (measured === 'hidden') throw new NotChecked('This database user may not see what the server has counted.', `GRANT SELECT ON performance_schema.* TO ${me};`);
  throw new NotChecked(
    `The server does not measure its queries. Set performance_schema=ON in its configuration and restart it.${mariadb ? ' At MariaDB it is off unless someone switched it on.' : ''}`
  );
}

const numbersRunOut: MyCheck = {
  id: 'numbers-run-out',
  area: 'safety',
  title: 'Counters that are running out of numbers',
  fine: 'All counters have enough numbers left',
  why: 'An "int" column ends at 2,147,483,647. After that, no new row can be stored.',
  async run({ select, database }) {
    const rows = await select(
      `SELECT t.table_name AS tab, c.column_name AS col, c.column_type AS type, c.data_type AS base, t.auto_increment + 0e0 AS next
       FROM information_schema.tables t JOIN information_schema.columns c ON c.table_schema = t.table_schema AND c.table_name = t.table_name AND c.extra LIKE '%auto_increment%'
       WHERE t.table_schema = ? AND t.auto_increment IS NOT NULL`,
      [database]
    );
    const bits: Record<string, number> = { tinyint: 8, smallint: 16, mediumint: 24, int: 32, bigint: 64 };
    return rows
      .map((r) => {
        const unsigned = /unsigned/.test(String(r.type));
        const max = 2 ** ((bits[String(r.base).toLowerCase()] ?? 64) - (unsigned ? 0 : 1)) - 1;
        return { ...r, unsigned, max, used: Number(r.next) / max };
      })
      .filter((r) => r.used >= 0.75)
      .sort((a, b) => b.used - a.used)
      .map((r): Item => ({
        target: `${r.tab}.${r.col}`,
        detail: `At ${Number(r.next).toLocaleString('en-US')} of ${r.max.toLocaleString('en-US')} (${percent(Math.min(1, r.used))}).`,
        level: r.used >= 0.9 ? 'serious' : 'warning',
        ...(r.base === 'bigint' ? {} : {
          fix: `ALTER TABLE ${quote(database)}.${quote(r.tab)} MODIFY ${quote(r.col)} BIGINT${r.unsigned ? ' UNSIGNED' : ''} NOT NULL AUTO_INCREMENT;`,
          caution: 'It writes the table anew; nobody can write to it meanwhile. Columns in other tables that point to it have to become BIGINT too.',
        }),
      }));
  },
};

const connections: MyCheck = {
  id: 'connections',
  area: 'safety',
  title: 'Few connections are left',
  fine: 'Enough connections are free',
  why: 'When all are taken, every new visitor gets an error.',
  async run({ select }) {
    const [{ Value: used }] = await select(`SHOW GLOBAL STATUS LIKE 'Threads_connected'`);
    const [{ max }] = await select('SELECT @@max_connections AS max');
    const share = Number(used) / Number(max);
    if (share < 0.8) return [];
    return [{ target: 'The whole server', detail: `${used} of ${max} are taken. Let your app keep fewer open, or raise max_connections.`, level: share >= 0.95 ? 'serious' : 'warning' }];
  },
};

const slowQueries: MyCheck = {
  id: 'slow-queries',
  area: 'speed',
  title: 'Slow queries',
  fine: 'No query that runs often is slow',
  why: `These took the most time of all that ran at least ${MIN_CALLS} times and needed ${MIN_MS} ms or more on average. Values are left out: ? stands for what your app fills in. Put EXPLAIN in front of one, with real values, to see how the database runs it.`,
  async run(db) {
    needsCounting(db);
    // The server counts in millionths of a millionth of a second
    const rows = await db.select(
      `SELECT digest_text AS query, count_star + 0e0 AS calls, sum_timer_wait / 1e12 AS total, (sum_rows_sent + sum_rows_affected) / count_star AS answer, sum_rows_examined / count_star AS looked,
              sum_no_index_used + 0e0 AS without
       FROM performance_schema.events_statements_summary_by_digest WHERE schema_name = ? AND digest_text IS NOT NULL ORDER BY sum_timer_wait DESC LIMIT 500`,
      [db.database]
    );
    const all = rows.reduce((sum, q) => sum + Number(q.total), 0);
    return rows
      .filter((q) => Number(q.calls) >= MIN_CALLS && (Number(q.total) / Number(q.calls)) * 1000 >= MIN_MS)
      .filter((q) => /^[(\s]*(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH)\b/i.test(q.query) && !/\b(information_schema|performance_schema|mysql)`? \./i.test(q.query))
      .slice(0, 10)
      .map((q): Item => {
        const [calls, total, looked, answer] = [q.calls, q.total, q.looked, q.answer].map(Number);
        const mean = total / calls;
        const query = String(q.query);
        return {
          target: query.length > 2000 ? `${query.slice(0, 2000)}…` : query,
          detail: [
            `${duration(mean)} on average, ${count(calls, 'time')}: ${percent(total / all)} of all the time.`,
            `It looks at ${count(looked, 'row')} for ${count(answer, 'row')} each time.`,
            ...(Number(q.without) / calls > 0.5 ? ['No index is used.'] : []),
          ].join(' '),
          level: mean >= 1 || (mean >= 0.1 && total / all >= 0.2) ? 'warning' : 'tip',
        };
      });
  },
};

const wholeReads: MyCheck = {
  id: 'whole-table-reads',
  area: 'speed',
  title: 'Large tables that are read from start to end',
  fine: 'No large table is read from start to end again and again',
  why: 'A query that finds no fitting index reads every row. That gets slower with every row that is added. The slow queries show which column is searched. Backups read whole tables too and count here.',
  async run(db) {
    needsCounting(db);
    const rows = await db.select(
      `SELECT t.table_name AS tab, t.table_rows + 0e0 AS total, u.count_read / t.table_rows AS times
       FROM performance_schema.table_io_waits_summary_by_index_usage u JOIN information_schema.tables t ON t.table_schema = u.object_schema AND t.table_name = u.object_name
       WHERE u.object_schema = ? AND u.index_name IS NULL AND t.table_rows >= ${LARGE_TABLE} AND u.count_read >= t.table_rows * 100 ORDER BY u.count_read DESC`,
      [db.database]
    );
    return rows.map((t): Item => ({
      target: t.tab,
      detail: `All ${count(Number(t.total), 'row')} were read about ${count(Number(t.times), 'time')} in ${duration(db.uptime)}.`,
      level: Number(t.times) >= 1000 ? 'warning' : 'tip',
    }));
  },
};

const doubled: MyCheck = {
  id: 'needless-index',
  area: 'space',
  title: 'Indexes that another one makes needless',
  fine: 'No index is there twice',
  why: 'Every index takes space and is written to with every change of the table. One whose columns are the first columns of another index brings nothing.',
  async run(db) {
    return needless(await db.indexes()).map(({ index, keep }): Item => ({
      target: index.name,
      detail: `On ${index.table} (${index.columns.join(', ')}). ${keep.name === 'PRIMARY' ? 'The primary key' : keep.name} (${keep.columns.join(', ')}) does the same.`,
      level: 'tip',
      fix: `ALTER TABLE ${quote(db.database)}.${quote(index.table)} DROP INDEX ${quote(index.name)};`,
      caution: 'The table stays in use. A query that names this index with FORCE INDEX fails afterwards.',
    }));
  },
};

const unused: MyCheck = {
  id: 'unused-index',
  area: 'space',
  title: 'Indexes nobody uses',
  fine: 'Every index is used',
  why: 'They take space and slow down every change of the table. If you read from a copy of this database, look there as well: each server counts only its own queries.',
  async run(db) {
    needsCounting(db);
    if (db.uptime < 7 * DAY) {
      throw new NotChecked(`The server has only been counting for ${duration(db.uptime)}, since it started. After 7 days the answer can be trusted.`);
    }
    const rows = await db.select(
      `SELECT object_name AS tab, index_name AS name FROM performance_schema.table_io_waits_summary_by_index_usage WHERE object_schema = ? AND index_name IS NOT NULL AND count_star = 0`,
      [db.database]
    );
    const keys = await db.select(
      `SELECT table_name AS tab, constraint_name AS name, column_name AS col FROM information_schema.key_column_usage
       WHERE table_schema = ? AND referenced_table_name IS NOT NULL ORDER BY table_name, constraint_name, ordinal_position`,
      [db.database]
    );
    const held = new Map<string, string[]>();
    for (const k of keys) held.set(`${k.tab}\0${k.name}`, [...(held.get(`${k.tab}\0${k.name}`) ?? []), k.col]);
    const sizes = new Map((await db.select(`SELECT table_name AS tab, table_rows + 0e0 AS total FROM information_schema.tables WHERE table_schema = ?`, [db.database])).map((t) => [t.tab, Number(t.total)]));
    const all = await db.indexes();
    const twice = new Set(needless(all).map(({ index }) => index));
    const idle = new Set(rows.map((r) => `${r.tab}\0${r.name}`));
    return all
      .filter((i) => idle.has(`${i.table}\0${i.name}`) && !i.unique && !i.bound && i.sorted && !twice.has(i) && (sizes.get(i.table) ?? 0) >= LARGE_TABLE)
      // MySQL refuses to drop the index of a foreign key
      .filter((i) => ![...held].some(([key, columns]) => key.startsWith(`${i.table}\0`) && columns.every((c) => i.columns.slice(0, columns.length).includes(c))))
      .map((i): Item => ({
        target: i.name,
        detail: `On ${i.table} (${i.columns.join(', ')}), ${count(sizes.get(i.table) ?? 0, 'row')}. Not used in ${duration(db.uptime)}.`,
        level: 'tip',
        fix: `ALTER TABLE ${quote(db.database)}.${quote(i.table)} DROP INDEX ${quote(i.name)};`,
        caution: 'Something that runs once a month or year may still need it.',
      }));
  },
};

const wasted: MyCheck = {
  id: 'wasted-space',
  area: 'space',
  title: 'Tables with much empty space',
  fine: 'No table holds much empty space',
  why: 'Deleted rows leave gaps that only this table can fill again. After a large clean-up they stay on the disk.',
  async run({ select, database }) {
    const rows = await select(
      `SELECT table_name AS tab, data_free + 0e0 AS free, data_length + index_length + 0e0 AS used FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE' AND data_free >= ${100 * MB} AND data_free > (data_length + index_length) * 0.5 AND @@innodb_file_per_table = 1 ORDER BY data_free DESC`,
      [database]
    );
    return rows.map((t): Item => ({
      target: t.tab,
      detail: `${size(Number(t.free))} empty beside ${size(Number(t.used))} in use.`,
      level: 'tip',
      fix: `OPTIMIZE TABLE ${quote(database)}.${quote(t.tab)};`,
      caution: 'It writes the table anew and needs as much free disk space meanwhile. Only worth it if the space is not filled again soon.',
    }));
  },
};

const noPrimaryKey: MyCheck = {
  id: 'no-primary-key',
  area: 'safety',
  title: 'Tables without a primary key',
  fine: 'Every table has a primary key',
  why: 'A row cannot be named for sure, so the same one can be there twice. Copying changes to another server gets very slow without a key.',
  async run({ select, database }) {
    const rows = await select(
      `SELECT t.table_name AS tab, t.table_rows + 0e0 AS total,
              EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name AND LOWER(c.column_name) = 'id') AS has_id,
              EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name AND c.extra LIKE '%auto_increment%') AS counts
       FROM information_schema.tables t WHERE t.table_schema = ? AND t.table_type = 'BASE TABLE'
         AND NOT EXISTS (SELECT 1 FROM information_schema.statistics s WHERE s.table_schema = t.table_schema AND s.table_name = t.table_name AND s.index_name = 'PRIMARY')
       ORDER BY t.table_rows DESC, 1`,
      [database]
    );
    return rows.map((t): Item => ({
      target: t.tab,
      detail: `About ${count(Number(t.total), 'row')}.${Number(t.counts) ? ' It has an AUTO_INCREMENT column that can become the key.' : ''}`,
      level: 'tip',
      ...(Number(t.counts) ? {} : {
        fix: `ALTER TABLE ${quote(database)}.${quote(t.tab)} ADD COLUMN ${Number(t.has_id) ? 'row_id' : 'id'} BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST;`,
        caution: 'If a column names each row already, make that one the key instead. This command writes the table anew; nobody can write to it meanwhile.',
      }),
    }));
  },
};

const oldEngine: MyCheck = {
  id: 'old-engine',
  area: 'safety',
  title: 'Tables that can break in a crash',
  fine: 'Every table survives a crash',
  why: 'MyISAM and Aria tables know no transactions and lock the whole table for each change. After a crash, MyISAM tables have to be repaired.',
  async run({ select, database }) {
    const rows = await select(
      `SELECT table_name AS tab, engine AS kind, table_rows + 0e0 AS total FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE' AND engine IN ('MyISAM', 'Aria') ORDER BY 1`,
      [database]
    );
    return rows.map((t): Item => ({
      target: t.tab,
      detail: `Stored with ${t.kind}, about ${count(Number(t.total), 'row')}.`,
      level: 'warning',
      fix: `ALTER TABLE ${quote(database)}.${quote(t.tab)} ENGINE = InnoDB;`,
      caution: 'It writes the table anew; nobody can write to it meanwhile.',
    }));
  },
};

export const MYSQL_CHECKS: MyCheck[] = [numbersRunOut, connections, slowQueries, wholeReads, doubled, unused, wasted, oldEngine, noPrimaryKey];

/** Everything runs in one read-only transaction, so not even a mistake in here could change data. */
export async function checkMySql(adapter: MySqlAdapter, database: string): Promise<CheckUp> {
  const { conn } = await adapter.connect();
  const select = async (sql: string, params?: string[]): Promise<any[]> => {
    const options = { sql, timeout: QUESTION_MS + 3000 };
    const [rows] = params ? await conn.execute(options, params) : await conn.query(options);
    return rows as any[];
  };
  try {
    const [{ version, found }] = await select('SELECT VERSION() AS version, EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = ?) AS found', [database]);
    if (!Number(found)) throw Object.assign(new Error(`Unknown database ${database}`), { code: 'ER_BAD_DB_ERROR' });
    const mariadb = /mariadb/i.test(version);
    // MySQL counts in milliseconds, MariaDB in seconds
    await select(mariadb ? `SET SESSION max_statement_time = ${QUESTION_MS / 1000}` : `SET SESSION max_execution_time = ${QUESTION_MS}`);
    // MySQL 8 keeps sizes for a day; ask for those of now
    if (!mariadb) await select('SET SESSION information_schema_stats_expiry = 0').catch((err) => { if (err.fatal) throw err; });
    await select('START TRANSACTION READ ONLY');
    const [{ on, who }] = await select('SELECT @@performance_schema AS `on`, CURRENT_USER() AS who');
    const measured = Number(on) !== 1 ? 'no' : await select('SELECT 1 FROM performance_schema.table_io_waits_summary_by_index_usage LIMIT 1').then(
      () => 'yes' as const,
      (err) => { if (err.fatal) throw err; return 'hidden' as const; }
    );
    const [{ Value: uptime }] = await select(`SHOW GLOBAL STATUS LIKE 'Uptime'`);

    let indexes: Promise<MyIndex[]> | undefined;
    const context: MyContext = {
      database, mariadb, select, measured, me: String(who).split('@').map((part) => `'${part.replace(/'/g, "''")}'`).join('@'), uptime: Number(uptime),
      indexes: () => (indexes ??= select(
        `SELECT table_name AS tab, index_name AS name, non_unique AS many, column_name AS col, sub_part AS part, collation AS dir, index_type AS kind
         FROM information_schema.statistics WHERE table_schema = ? ORDER BY table_name, index_name, seq_in_index`,
        [database]
      ).then((rows) => {
        const found = new Map<string, MyIndex>();
        for (const r of rows) {
          const id = `${r.tab}\0${r.name}`;
          const index = found.get(id) ?? {
            table: r.tab, name: r.name, keys: [], columns: [], unique: Number(r.many) === 0, bound: r.name === 'PRIMARY', scope: r.kind, sorted: r.kind === 'BTREE',
          };
          // An index over an expression has no name for it here, so it equals no other
          index.keys.push(r.col === null ? `expression of ${r.name}` : `${r.col} ${r.part ?? ''} ${r.dir ?? ''}`);
          index.columns.push(r.col ?? 'expression');
          found.set(id, index);
        }
        return [...found.values()];
      })),
    };
    return await runChecks(MYSQL_CHECKS, context, BUDGET_MS, async (work) => {
      try {
        return await work();
      } catch (err: any) {
        if (err.fatal) throw new ConnectionLost(err);
        throw err;
      }
    });
  } finally {
    conn.destroy();
  }
}
