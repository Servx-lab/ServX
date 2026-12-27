/** The slow queries of a PostgreSQL database, from pg_stat_statements, and what an index could do for them. */

import { count, duration, NotChecked, percent, type Item } from './check';
import { LARGE_TABLE, type PgCheck, type PgContext } from './postgresContext';

const MIN_CALLS = 20;
const MIN_MS = 20;
const MAX_QUERIES = 10;

const quote = (name: string) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);

/** A part of an execution plan, as EXPLAIN writes it. */
export interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  Schema?: string;
  Alias?: string;
  Filter?: string;
  'Plan Rows'?: number;
  'Workers Planned'?: number;
  Plans?: PlanNode[];
}

export interface WholeRead {
  schema: string;
  table: string;
  filter?: string;
  /** Rows the planner expects to be left. */
  left: number;
  /** Columns, or lower(column), that the filter compares with one value. */
  equal: string[];
}

/** Splits "(a) AND (b)" at its top level. An OR anywhere on it means that no part can be used alone. */
function conditions(filter: string): string[] {
  let text = filter.trim();
  const closes = (from: number) => {
    let depth = 0;
    let quoted = '';
    for (let i = from; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === quoted) quoted = ''; }
      else if (c === "'" || c === '"') quoted = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) return i;
    }
    return -1;
  };
  while (text[0] === '(' && closes(0) === text.length - 1) text = text.slice(1, -1).trim();
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') { i = closes(i); if (i < 0) return []; }
    else if (text[i] === "'" || text[i] === '"') { i = text.indexOf(text[i], i + 1); if (i < 0) return []; }
    else if (/^ OR /.test(text.slice(i, i + 4))) return [];
    else if (/^ AND /.test(text.slice(i, i + 5))) { parts.push(text.slice(start, i)); start = i + 5; }
  }
  parts.push(text.slice(start));
  return parts.length > 1 ? parts.flatMap(conditions) : [text];
}

const NAME = String.raw`(?:[a-z_][a-z0-9_]*|"(?:[^"]|"")+")`;
const CAST = String.raw`(?:::[a-z ]+(?:\(\d+\))?)?`;
/** Only between kinds of text does an index on the column still help. */
const TEXT = String.raw`(?:::(?:text|bpchar|character(?: varying)?)(?:\(\d+\))?)?`;
/** "o.customer_id = $1", also behind a cast or inside lower(). The value may not be another column. */
const EQUAL = new RegExp(String.raw`^(lower\()?\(*(?:${NAME}\.)?(${NAME})\)*${TEXT}\)*${TEXT} = \(*(?:(?:lower|upper)\()?\(*(?:\$\d+|'(?:[^']|'')*'|-?\d+(?:\.\d+)?|(?:InitPlan|SubPlan) .*)\)*${CAST}\)*${CAST}$`);

export function equalColumns(filter: string): string[] {
  return conditions(filter).flatMap((part) => {
    const match = EQUAL.exec(part);
    return match ? [match[1] ? `lower(${match[2]})` : match[2]] : [];
  });
}

/** Every table the plan reads from start to end. */
export function wholeReads(node: PlanNode, share = 1): WholeRead[] {
  // Below this point several processes divide the rows, and the plan counts those of one
  const workers = node['Workers Planned'] ?? 0;
  const below = workers ? workers + Math.max(0, 1 - 0.3 * workers) : share;
  const own = node['Node Type'] === 'Seq Scan' && node['Relation Name']
    ? [{ schema: node.Schema ?? 'public', table: node['Relation Name'], filter: node.Filter, left: (node['Plan Rows'] ?? 0) * share, equal: node.Filter ? equalColumns(node.Filter) : [] }]
    : [];
  return [...own, ...(node.Plans ?? []).flatMap((child) => wholeReads(child, below))];
}

/** Asks how the database would run the query, without running it. From PostgreSQL 16 on that works without its values. */
async function planOf({ client, version, rows }: PgContext, query: string): Promise<(WholeRead & { rows: number })[] | null> {
  if (version < 160_000) return null;
  const values = Math.max(0, ...[...query.matchAll(/\$(\d+)/g)].map(([, n]) => Number(n)));
  if (values > 1000) return null;
  await client.query('SAVEPOINT plan; SET LOCAL search_path = "$user", public, extensions');
  try {
    const text = `EXPLAIN (GENERIC_PLAN, VERBOSE, FORMAT JSON) ${query}`;
    // Sent with values, the server refuses a text that holds more than one command. But then it plans for just those
    // values, so what passed is sent again without them.
    await client.query({ text, values: Array(values).fill(null), queryMode: 'extended' } as any);
    const { rows: [answer] } = await client.query(text);
    const found = wholeReads(answer['QUERY PLAN'][0].Plan);
    const sizes = await rows<{ schema: string; name: string; rows: number }>(
      `SELECT n.nspname::text AS schema, t.relname::text AS name, t.reltuples::float8 AS rows FROM pg_catalog.pg_class t JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE t.relname = ANY ($1)`,
      [found.map((f) => f.table)]
    );
    return found.map((f) => ({ ...f, rows: sizes.find((s) => s.schema === f.schema && s.name === f.table)?.rows ?? 0 })).filter((f) => f.rows >= LARGE_TABLE);
  } catch {
    // A table that is gone, a type that has to be known: then there is no plan, but still a slow query
    return null;
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT plan');
  }
}

const slowQueries: PgCheck = {
  id: 'slow-queries',
  area: 'speed',
  title: 'Slow queries',
  fine: 'No query that runs often is slow',
  why: `These took the most time of all that ran at least ${MIN_CALLS} times and needed ${MIN_MS} ms or more on average. Values are left out: $1 stands for what your app fills in.`,
  async run(db) {
    const [extension] = await db.rows(
      `SELECT format('%I.pg_stat_statements', n.nspname) AS view, format('%I.pg_stat_statements_info', n.nspname) AS info, to_regclass(format('%I.pg_stat_statements_info', n.nspname)) IS NOT NULL AS dated
       FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_stat_statements'`
    );
    if (!extension) {
      throw new NotChecked(
        'The database does not measure its queries yet. The extension pg_stat_statements does that, at hardly any cost. With hosted databases one command is enough; on a server of your own it also has to be in shared_preload_libraries.',
        'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;'
      );
    }
    const total = db.version >= 130_000 ? 'total_exec_time' : 'total_time';
    const found = await db.rows(
      `SELECT max(left(query, 20000)) AS query, sum(calls)::float8 AS calls, sum(${total})::float8 AS total, sum(rows)::float8 AS rows,
              sum(shared_blks_read)::float8 AS read, sum(shared_blks_hit)::float8 AS hit, (sum(sum(${total})) OVER ())::float8 AS all
       FROM ${extension.view} WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
       GROUP BY queryid ORDER BY sum(${total}) DESC LIMIT 500`
    ).catch((err) => {
      if (/shared_preload_libraries/.test(err.message)) throw new NotChecked('pg_stat_statements is installed but not running. It has to be named in shared_preload_libraries, and the database started again.');
      throw err;
    });
    const hidden = found.some((q) => q.query === null || q.query === '<insufficient privilege>');
    const [since] = extension.dated ? await db.rows(`SELECT extract(epoch FROM now() - stats_reset)::float8 AS seconds FROM ${extension.info}`) : [];

    const items: Item[] = [];
    for (const q of found) {
      if (items.length === MAX_QUERIES) break;
      const mean = q.total / q.calls;
      const text = String(q.query ?? '').trim();
      // Questions about the database itself come from tools like this one
      if (q.calls < MIN_CALLS || mean < MIN_MS || !/^(\/\*[^]*?\*\/\s*)*\(*\s*(select|insert|update|delete|with|merge)\b/i.test(text) || /\b(pg_catalog|pg_stat|pg_class|information_schema)/i.test(text)) continue;
      const plan = text.length < 20_000 ? await planOf(db, text) : null;
      const read = plan?.[0];
      // Worth an index only when it leaves out most of the table
      const helped = plan?.find((p) => p.equal.length && p.left < p.rows / 10);
      items.push({
        target: text.length > 2000 ? `${text.slice(0, 2000)}…` : text,
        detail: [
          `${duration(mean / 1000)} on average, ${count(q.calls, 'time')}${since ? ` in ${duration(since.seconds)}` : ''}: ${percent(q.total / q.all)} of all the time.`,
          `${count(q.rows / q.calls, 'row')} each time.`,
          ...(helped ?? read ? [`It reads all ${count((helped ?? read)!.rows, 'row')} of ${(helped ?? read)!.table}${helped ? ` to find about ${count(Math.max(1, helped.left), 'row')}` : ''}.`] : []),
        ].join(' '),
        level: mean >= 1000 || (mean >= 100 && q.total / q.all >= 0.2) ? 'warning' : 'tip',
        ...(helped
          ? {
              fix: `CREATE INDEX CONCURRENTLY ON ${quote(helped.schema)}.${quote(helped.table)} (${helped.equal.join(', ')});`,
              caution: 'A suggestion from the plan of this query. Run it alone, not inside a transaction, and check again in a few days whether it helped.',
            }
          : text.length <= 2000
            ? {
                fix: `EXPLAIN ${db.version >= 160_000 ? '(GENERIC_PLAN) ' : ''}${text.replace(/;?\s*$/, ';')}`,
                caution: `This only shows how the database runs it.${db.version >= 160_000 ? '' : ' Put real values in place of $1, $2 first.'}`,
              }
            : {}),
      });
    }
    if (hidden && !items.length) {
      throw new NotChecked('This database user may not see the queries of others.', `GRANT pg_read_all_stats TO ${db.me};`);
    }
    return items;
  },
};

export const QUERY_CHECKS: PgCheck[] = [slowQueries];
