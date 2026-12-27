import { equalColumns, wholeReads } from '../src/domains/databases/checkup/postgresQueries';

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
