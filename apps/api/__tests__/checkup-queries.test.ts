import type { PgContext } from '../src/domains/databases/checkup/postgresContext';
import { equalColumns, QUERY_CHECKS, wholeReads } from '../src/domains/databases/checkup/postgresQueries';

describe('the condition of a plan', () => {
  it.each([
    ['(orders.customer_id = $1)', ['customer_id']],
    ['(lower(c.email) = lower($1))', ['lower(email)']],
    ['((orders."Shop Id" = $1) AND (orders.total > ($2)::numeric))', ['"Shop Id"']],
    ["((customers.status)::text = 'ok'::text)", ['status']],
    ['((a.x = $1) AND ((a.y = $2) OR (a.z = 1)))', ['x']],
    ["(t.name = 'a AND (b = 1'::text)", ['name']],
    ['(t.id = (InitPlan 1).col1)', ['id']],
  ])('%s can use an index', (filter, columns) => expect(equalColumns(filter)).toEqual(columns));

  it.each([
    '((a.x = $1) OR (a.y = $2))', '(a.x = b.y)', '((items.order_id + 1) = $2)', '(NOT done)', '((t.d)::date = $1)', "((t.data ->> 'k'::text) = $1)", '(upper(c.email) = $1)', '(t.a <> $1)', '(broken = ',
  ])('%s cannot', (filter) => expect(equalColumns(filter)).toEqual([]));

  it('counts the rows of all processes that share a table', () => {
    const [read] = wholeReads({ 'Node Type': 'Gather', 'Workers Planned': 2, Plans: [{ 'Node Type': 'Seq Scan', 'Relation Name': 'orders', Schema: 'public', Filter: '(orders.a = $1)', 'Plan Rows': 1000 }] });
    expect(read).toEqual({ schema: 'public', table: 'orders', filter: '(orders.a = $1)', left: 2400, equal: ['a'] });
  });
});

describe('slow queries', () => {
  const extension = [{ view: 'public.pg_stat_statements', info: 'public.pg_stat_statements_info', dated: false }];
  const query = { query: 'SELECT * FROM orders WHERE a = $1', calls: 100, total: 50_000, rows: 100, all: 100_000 };
  const run = (answers: any[][], plan?: unknown, version = 160004) => {
    const sent: any[] = [];
    const client = { query: async (q: any) => { sent.push(q); return { rows: [{ 'QUERY PLAN': [{ Plan: plan }] }] }; } };
    return QUERY_CHECKS[0].run({ client, version, me: 'me', rows: async () => answers.shift() ?? [] } as unknown as PgContext).then((items) => ({ items: items!, sent }));
  };

  it('tells how to switch the measuring on', async () => {
    await expect(run([])).rejects.toMatchObject({ fix: 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;' });
  });

  it('suggests an index when it leaves out most of the table', async () => {
    const scan = { 'Node Type': 'Seq Scan', 'Relation Name': 'orders', Schema: 'public', Filter: '(orders.a = $1)', 'Plan Rows': 10 };
    const { items, sent } = await run([extension, [query], [{ schema: 'public', name: 'orders', rows: 1e6 }]], scan);
    expect(items[0]).toMatchObject({ level: 'warning', fix: 'CREATE INDEX CONCURRENTLY ON public.orders (a);' });
    expect(items[0].detail).toBe('500 ms on average, 100 times: 50 % of all the time. 1 row each time. It reads all 1,000,000 rows of orders to find about 10 rows.');
    // The text is first sent in the way that allows one command only
    expect(sent[1]).toMatchObject({ queryMode: 'extended', values: [null] });
    expect(sent.at(-1)).toBe('ROLLBACK TO SAVEPOINT plan');

    const half = await run([extension, [query], [{ schema: 'public', name: 'orders', rows: 1e6 }]], { ...scan, 'Plan Rows': 5e5 });
    expect(half.items[0].fix).toMatch(/^EXPLAIN \(GENERIC_PLAN\) SELECT/);
  });

  it('never sends the text to a server that cannot plan without values', async () => {
    const { items, sent } = await run([extension, [query]], undefined, 150000);
    expect(sent).toEqual([]);
    expect(items[0].caution).toContain('real values');
  });

  it('leaves out rare, fast and foreign questions', async () => {
    const { items } = await run([extension, [
      { ...query, calls: 3 }, { ...query, total: 100 }, { ...query, query: 'VACUUM orders' }, { ...query, query: 'select * from pg_catalog.pg_class' },
    ]]);
    expect(items).toEqual([]);
  });

  it('does not call it fine when it may not see the queries of others', async () => {
    await expect(run([extension, [{ ...query, query: '<insufficient privilege>' }]])).rejects.toMatchObject({ fix: 'GRANT pg_read_all_stats TO me;' });
  });
});
