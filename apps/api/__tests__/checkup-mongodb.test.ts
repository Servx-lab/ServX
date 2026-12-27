import { Long, ObjectId } from 'mongodb';

import { needless } from '../src/domains/databases/checkup/indexes';
import { MONGO_CHECKS, shapeOf, toIndex, type MongoContext } from '../src/domains/databases/checkup/mongodb';

const check = (id: string) => MONGO_CHECKS.find((c) => c.id === id)!;
const MB = 1024 ** 2;

describe('the shape of a query', () => {
  it('shows the fields and none of the values', () => {
    const filter = { email: 'ann@example.com', $or: [{ age: { $gt: 5 } }, { id: new ObjectId() }], tags: { $in: ['secret', 'b'] }, at: new Date(), n: Long.fromNumber(5), none: null };
    expect(shapeOf('users', { command: { find: 'users', filter, sort: { at: -1 } } })).toBe(
      'users.find({"email":?,"$or":[{"age":{"$gt":?}},{"id":?}],"tags":{"$in":?},"at":?,"n":?,"none":?}).sort({"at":-1})'
    );
    expect(shapeOf('users', { op: 'update', command: { q: { mail: 'x' }, u: { $set: { password: 'y' } } } })).toBe('users.update({"mail":?})');
    expect(shapeOf('users', { command: { aggregate: 'users', pipeline: [{ $match: { city: 'Rome' } }] } })).toBe('users.aggregate([{"$match":{"city":?}}])');
    expect(shapeOf('users', { op: 'command', command: { ping: 1 } })).toBeNull();
  });
});

describe('indexes', () => {
  const index = (name: string, key: Record<string, unknown>, more = {}) => toIndex('orders', { v: 2, name, key, ...more }, 5 * MB);

  it('with other rules are not the same', () => {
    const plain = index('plain', { a: 1 });
    const names = (...others: ReturnType<typeof index>[]) => needless([plain, ...others]).map((n) => n.index.name);
    expect(names(index('long', { a: 1, b: -1 }))).toEqual(['plain']);
    expect(names(index('part', { a: 1, b: 1 }, { partialFilterExpression: { x: 1 } }))).toEqual([]);
    expect(names(index('other', { a: 1, b: 1 }, { collation: { locale: 'fr' } }))).toEqual([]);
    expect(names(index('hashed', { a: 'hashed' }))).toEqual([]);
  });

  it('that delete old documents are left alone', () => expect(index('ttl', { at: 1 }, { expireAfterSeconds: 60 }).special).toBe(true));

  const context = (since: number, ops = 0): MongoContext => ({
    names: ['orders'], uptime: 1, collections: async () => [], indexes: async () => [index('idle', { a: 1 }), index('_id_', { _id: 1 })],
    db: { collection: () => ({ aggregate: () => ({ toArray: async () => [{ name: 'idle', accesses: { ops: Long.fromNumber(ops), since: new Date(Date.now() - since * 86_400_000) } }] }) }) } as any,
  });

  it('are first hidden, then dropped', async () => {
    const found = await check('unused-index').run(context(20));
    expect(found).toHaveLength(1);
    expect(found![0].fix).toMatch(/^db\.getCollection\("orders"\)\.hideIndex\("idle"\)/);
    expect(await check('unused-index').run(context(20, 4))).toEqual([]);
  });

  it('are not judged after a few days', async () => {
    await expect(check('unused-index').run(context(2))).rejects.toThrow('only been counting for');
  });
});

it('tells how to switch the profiler on, and where Atlas shows it', async () => {
  const db = (command: () => Promise<unknown>) => ({ db: { databaseName: 'shop', command, collection: () => ({ find: () => ({ toArray: async () => [] }) }) }, names: [] } as unknown as MongoContext);
  await expect(check('slow-queries').run(db(async () => ({ was: 0 })))).rejects.toMatchObject({ fix: 'db.setProfilingLevel(1, { slowms: 100 })' });
  await expect(check('slow-queries').run(db(async () => { throw Object.assign(new Error('no'), { code: 13 }); }))).rejects.toThrow('Query Insights');
  expect(await check('slow-queries').run(db(async () => ({ was: 1 })))).toEqual([]);
});
