import { MYSQL_CHECKS, type MyContext, type MyIndex } from '../src/domains/databases/checkup/mysql';

const index = (name: string, columns: string[], more: Partial<MyIndex> = {}): MyIndex => ({ table: 'orders', name, columns, keys: columns, unique: false, bound: false, scope: 'BTREE', sorted: true, ...more });
const run = (id: string, answers: any[][], more: Partial<MyContext> = {}) =>
  MYSQL_CHECKS.find((c) => c.id === id)!.run({
    database: 'shop', mariadb: false, uptime: 30 * 86400, measured: 'yes', me: "'app'@'%'", select: async () => answers.shift() ?? [], indexes: async () => [], ...more,
  });

it('knows where each kind of number ends', async () => {
  const row = { tab: 'orders', col: 'id', base: 'int', next: 2_000_000_000 };
  const found = await run('numbers-run-out', [[{ ...row, type: 'int' }, { ...row, type: 'int unsigned', next: 3_500_000_000 }, { ...row, type: 'int unsigned' }, { ...row, base: 'bigint', type: 'bigint' }]]);
  expect(found!.map((i) => [i.level, i.fix])).toEqual([
    ['serious', 'ALTER TABLE `shop`.`orders` MODIFY `id` BIGINT NOT NULL AUTO_INCREMENT;'],
    ['warning', 'ALTER TABLE `shop`.`orders` MODIFY `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT;'],
  ]);
});

it('keeps the index of a foreign key, which MySQL would not drop', async () => {
  const indexes = async () => [index('idle', ['note']), index('fk', ['customer_id']), index('rule', ['mail'], { unique: true })];
  const idle = ['idle', 'fk', 'rule'].map((name) => ({ tab: 'orders', name }));
  const found = await run('unused-index', [idle, [{ tab: 'orders', name: 'c1', col: 'customer_id' }], [{ tab: 'orders', total: 50_000 }]], { indexes });
  expect(found!.map((i) => i.fix)).toEqual(['ALTER TABLE `shop`.`orders` DROP INDEX `idle`;']);
  await expect(run('unused-index', [], { indexes, uptime: 3600 })).rejects.toThrow('counting for 1 hour,');
});

it('puts names with a backtick into the command safely', async () => {
  const [found] = (await run('needless-index', [], { indexes: async () => [index('a`b', ['x'], { table: 'o`x' }), index('c', ['x', 'y'], { table: 'o`x' })] }))!;
  expect(found.fix).toBe('ALTER TABLE `shop`.`o``x` DROP INDEX `a``b`;');
});

it('says why it cannot know, and how to change that', async () => {
  await expect(run('slow-queries', [], { measured: 'no' })).rejects.toThrow('performance_schema=ON');
  await expect(run('slow-queries', [], { measured: 'hidden' })).rejects.toMatchObject({ fix: "GRANT SELECT ON performance_schema.* TO 'app'@'%';" });
});

it('lists slow queries without those of tools', async () => {
  const q = { query: 'SELECT * FROM `orders` WHERE `a` = ?', calls: 100, total: 20, answer: 1, looked: 9000, without: 100 };
  const found = await run('slow-queries', [[q, { ...q, calls: 5 }, { ...q, query: 'SELECT * FROM `information_schema` . `tables`' }, { ...q, query: 'SHOW TABLES' }]]);
  expect(found).toHaveLength(1);
  expect(found![0].detail).toBe('200 ms on average, 100 times: 25 % of all the time. It looks at 9,000 rows for 1 row each time. No index is used.');
});
