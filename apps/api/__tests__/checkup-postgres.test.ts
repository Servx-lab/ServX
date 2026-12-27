import { NotChecked } from '../src/domains/databases/checkup/check';
import type { PgContext, PgIndex } from '../src/domains/databases/checkup/postgresContext';
import { SAFETY_CHECKS, supports, TABLE_CHECKS } from '../src/domains/databases/checkup/postgresHealth';

const index = (more: Partial<PgIndex>): PgIndex => ({
  table: 'orders', name: 'i', sql: 'public.i', keys: more.columns ?? ['a'], columns: ['a'], bytes: 5 * 1024 ** 2, scans: 0, valid: true, partitioned: false, full: true, building: false,
  unique: false, bound: false, sorted: true, extra: [], scope: 'btree', ...more,
});
const key = { name: 'orders', sql: 'public.orders', constraint: 'fk', columns: ['customer_id'], other: 'customers', rows: 50_000, partitioned: false };

const database = (more: Partial<PgContext> & { answers?: any[][] }): PgContext => {
  const answers = [...(more.answers ?? [])];
  return {
    client: null as any, version: 160004, me: 'me', hidden: [], supabase: false, replica: false, counted: 30 * 86400,
    rows: async () => answers.shift() ?? [], indexes: async () => [], foreignKeys: async () => [], ...more,
  };
};
const run = (id: string, more: Parameters<typeof database>[0]) => [...SAFETY_CHECKS, ...TABLE_CHECKS].find((c) => c.id === id)!.run(database(more));

describe('foreign keys', () => {
  it('are helped by an index that begins with their columns, in any order', () => {
    const two = { name: 'orders', columns: ['a', 'b'] };
    expect(supports(index({ columns: ['b', 'a', 'c'] }), two)).toBe(true);
    expect(supports(index({ columns: ['a', 'c', 'b'] }), two)).toBe(false);
    expect(supports(index({ columns: ['a', 'b'], full: false }), two)).toBe(false);
    expect(supports(index({ columns: ['a', 'b'], valid: false }), two)).toBe(false);
    expect(supports(index({ columns: ['a', 'b'], table: 'items' }), two)).toBe(false);
  });

  it('without one come with the command, and weigh more in a large table', async () => {
    const [found] = (await run('foreign-key-index', { foreignKeys: async () => [{ ...key, columns: ['Customer Id'] }] }))!;
    expect(found).toMatchObject({ level: 'warning', fix: 'CREATE INDEX CONCURRENTLY ON public.orders ("Customer Id");' });
    // A partitioned table cannot build it on the side
    const [parts] = (await run('foreign-key-index', { foreignKeys: async () => [{ ...key, rows: 5, partitioned: true }] }))!;
    expect(parts).toMatchObject({ level: 'tip', fix: 'CREATE INDEX ON public.orders (customer_id);' });
  });
});

describe('unused indexes', () => {
  const indexes = async () => [
    index({ name: 'idle' }), index({ name: 'used', scans: 3, columns: ['b'] }), index({ name: 'small', bytes: 1000, columns: ['c'] }), index({ name: 'rule', unique: true, columns: ['d'] }),
    index({ name: 'for_key', columns: ['customer_id'] }),
  ];

  it('leave out rules, small ones and the one a foreign key needs', async () => {
    const found = await run('unused-index', { indexes, foreignKeys: async () => [key] });
    expect(found!.map((i) => i.target)).toEqual(['idle']);
  });

  it('are not judged after a few days, nor on a copy', async () => {
    await expect(run('unused-index', { indexes, counted: 86400 })).rejects.toThrow(NotChecked);
    await expect(run('unused-index', { indexes, replica: true })).rejects.toThrow('read-only copy');
  });
});

describe('counters', () => {
  const counter = { name: 'orders', sql: 'public.orders', column: 'id', column_sql: 'id', sequence: 'public.orders_id_seq', type: 'integer', max: 2147483647, readable: true };

  it('near their end are serious', async () => {
    const found = await run('numbers-run-out', { answers: [[{ ...counter, last: 1_700_000_000 }, { ...counter, name: 'b', last: 2_000_000_000 }, { ...counter, last: 5 }]] });
    expect(found!.map((i) => [i.target, i.level])).toEqual([['b.id', 'serious'], ['orders.id', 'warning']]);
    expect(found![0].fix).toContain('TYPE bigint');
  });

  it('that this user may not read are not called fine', async () => {
    await expect(run('numbers-run-out', { answers: [[{ ...counter, last: null, readable: false }]] })).rejects.toThrow('may not read');
  });
});

it('does not call an index broken that is just being built', async () => {
  const found = await run('broken-index', { indexes: async () => [index({ name: 'broken', valid: false }), index({ name: 'in_work', valid: false, building: true })] });
  expect(found!.map((i) => i.fix)).toEqual(['REINDEX INDEX CONCURRENTLY public.i;']);
});
