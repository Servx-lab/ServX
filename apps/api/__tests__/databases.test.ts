import { Binary, Decimal128, Long, ObjectId, UUID } from 'mongodb';

const mockRow: { data: any; error: any } = { data: null, error: null };
jest.mock('../src/utils/supabaseAdmin', () => {
  const query: any = { select: () => query, eq: () => query, maybeSingle: async () => mockRow };
  return { supabaseAdmin: { from: () => query } };
});
jest.mock('../src/domains/admin/service', () => ({ resolveConnectionOwner: async (uid: string) => uid }));
const mockAdapter = { listDatabases: jest.fn(), listTables: jest.fn(), queryRows: jest.fn(), ping: jest.fn(), getStats: jest.fn(), close: jest.fn(async () => undefined) };
const mockResolve = jest.fn((..._: unknown[]) => mockAdapter);
jest.mock('../src/domains/databases/adapters', () => ({ resolveAdapter: (...args: unknown[]) => mockResolve(...args) }));

import { ValidationError } from '@servx/errors';

import { FirebaseAdapter } from '../src/domains/databases/adapters/firebase.adapter';
import { createMongoClient } from '../src/domains/databases/adapters/mongodb.adapter';
import { MySqlAdapter } from '../src/domains/databases/adapters/mysql.adapter';
import { OracleAdapter } from '../src/domains/databases/adapters/oracle.adapter';
import { PostgresAdapter } from '../src/domains/databases/adapters/postgres.adapter';
import { RedisAdapter } from '../src/domains/databases/adapters/redis.adapter';
import { assertColumns, likePattern, parseConnectionUri, tlsMode, tlsOptions, toPage, toPlain, withDeadline } from '../src/domains/databases/adapters/shared';
import { SupabaseAdapter } from '../src/domains/databases/adapters/supabase.adapter';
import { getCheckUp, getStats, listCollections, listDocuments, testConnection } from '../src/domains/databases/controller';
import { toDatabaseError } from '../src/domains/databases/errors';
import { assertDatabaseAddress, databaseAddress } from '../src/utils/publicNetwork';

async function call(handler: any, req: any) {
  const res = { json: jest.fn() };
  const next = jest.fn();
  await handler({ user: { uid: 'u' }, query: {}, body: {}, ...req }, res, next);
  return { json: res.json.mock.calls[0]?.[0], error: next.mock.calls[0]?.[0] };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRow.data = { provider: 'PostgreSQL', encrypted_config: '{"connectionUri":"postgresql://a:b@c/d"}', iv: '' };
  mockRow.error = null;
});

describe('values become small, plain JSON', () => {
  it('keeps every digit and names what cannot be shown', () => {
    const id = new ObjectId();
    const uuid = new UUID();
    expect(
      toPlain({
        id, uuid, big: Long.fromString('9007199254740993'), small: Long.fromNumber(5), price: Decimal128.fromString('1.10'),
        file: new Binary(Buffer.alloc(3000, 1)), bytes: Buffer.from([255, 0]), at: new Date(0), n: 10n, inf: Infinity, none: null, bad: new Date(NaN),
      })
    ).toEqual({
      id: id.toString(), uuid: uuid.toString(), big: '9007199254740993', small: 5, price: '1.10',
      file: `0x${'01'.repeat(16)}… (3,000 bytes)`, bytes: '0xff00 (2 bytes)', at: '1970-01-01T00:00:00.000Z', n: '10', inf: 'Infinity', none: null, bad: 'Invalid Date',
    });
  });

  it('cuts long texts and lists', () => {
    expect(toPlain('x'.repeat(5000))).toBe(`${'x'.repeat(2000)}… (5,000 characters)`);
    const list = toPlain(Array.from({ length: 500 }, (_, i) => i)) as unknown[];
    expect(list).toHaveLength(201);
    expect(list[200]).toBe('… 300 more');
  });

  it('reads one row more than a page to know whether there are more', () => {
    const rows = [{ a: 1 }, { b: 2 }, { a: 3 }];
    expect(toPage(rows, { limit: 2, offset: 0 })).toMatchObject({ rows: [{ a: 1 }, { b: 2 }], columns: [{ name: 'a' }, { name: 'b' }], hasMore: true });
    expect(toPage(rows, { limit: 3, offset: 0 }).hasMore).toBe(false);
  });
});

describe('statements', () => {
  it('only sorts and filters by columns that exist', () => {
    const columns = [{ name: 'id' }];
    expect(() => assertColumns(columns, { limit: 1, offset: 0, sort: { column: 'id', descending: false } })).not.toThrow();
    expect(() => assertColumns(columns, { limit: 1, offset: 0, sort: { column: 'id"; drop table x', descending: false } })).toThrow(ValidationError);
    expect(() => assertColumns(columns, { limit: 1, offset: 0, filter: { column: 'nope', text: 'x' } })).toThrow(ValidationError);
  });

  it('searches for % and _ as they are', () => expect(likePattern('50%_a|b')).toBe('%50|%|_a||b%'));
});

describe('addresses', () => {
  it.each([
    ['', 'prefer'], ['?sslmode=disable', 'off'], ['?sslmode=require', 'require'], ['?ssl-mode=REQUIRED', 'require'], ['?sslmode=verify-ca', 'verify-ca'],
    ['?sslmode=verify-full', 'verify'], ['?ssl-mode=VERIFY_IDENTITY', 'verify'], ['?sslaccept=strict', 'verify'], ['?ssl=true', 'require'], ['?ssl=false', 'off'],
    ['?ssl={"rejectUnauthorized":true}', 'verify'],
  ])('reads the SSL wish %s', (query, mode) => expect(tlsMode(new URL(`mysql://h/d${query}`))).toBe(mode));

  it('checks the certificate only when asked to', () => {
    expect(tlsOptions('prefer').rejectUnauthorized).toBe(false);
    expect(tlsOptions('verify').rejectUnauthorized).toBe(true);
  });

  it('refuses what can never work, with the reason', () => {
    expect(() => parseConnectionUri('mysql://a@b/c', ['postgresql:'])).toThrow('must look like postgresql://');
    expect(() => parseConnectionUri('postgresql://a:p#w@b/c', ['postgresql:'])).toThrow('percent-encoded');
    for (const make of [
      () => new PostgresAdapter({}), () => new MySqlAdapter({ connectionUri: 'postgresql://a/b' }), () => new RedisAdapter({ connectionUri: 'localhost' }),
      () => new SupabaseAdapter({ projectUrl: 'x', serviceRoleKey: 'y' }), () => new SupabaseAdapter({ projectUrl: 'https://x.supabase.co', serviceRoleKey: 'a\r\nb' }),
      () => new FirebaseAdapter({ serviceAccountJson: '{}' }), () => new OracleAdapter({ host: 'h)(x', serviceName: 's', username: 'u', password: 'p' }),
      () => createMongoClient('http://x'),
    ]) expect(make).toThrow(ValidationError);
  });

  it('keeps MongoDB away from files, proxies and the identity of the server', () => {
    for (const option of ['proxyHost=10.0.0.1', 'tlsCAFile=/etc/passwd', 'tlsCertificateKeyFile=/x', 'authMechanism=MONGODB-AWS', 'authMechanism=MONGODB-OIDC']) {
      expect(() => createMongoClient(`mongodb://db.example.com/?${option}`)).toThrow(ValidationError);
    }
    expect(() => createMongoClient('mongodb://u:p@db.example.com/?authSource=admin&tls=true')).not.toThrow();
  });
});

describe('private networks', () => {
  const env = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = env;
    delete process.env.ALLOW_PRIVATE_DATABASES;
  });

  it('are out of reach on the live server only', async () => {
    expect(() => assertDatabaseAddress('127.0.0.1')).not.toThrow();
    process.env.NODE_ENV = 'production';
    for (const host of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '[::1]', '::ffff:127.0.0.1']) expect(() => assertDatabaseAddress(host)).toThrow('not a public address');
    expect(() => assertDatabaseAddress('8.8.8.8')).not.toThrow();
    await expect(databaseAddress('localhost')).rejects.toThrow('not a public address');
    expect(() => createMongoClient('mongodb://10.0.0.1')).toThrow('not a public address');
    for (const adapter of [new PostgresAdapter({ connectionUri: 'postgresql://a:b@127.0.0.1:1/x' }), new MySqlAdapter({ connectionUri: 'mysql://a:b@localhost:1/x' }), new RedisAdapter({ connectionUri: 'redis://127.0.0.1:1' })]) {
      await expect(adapter.ping()).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
    }
    process.env.ALLOW_PRIVATE_DATABASES = 'true';
    expect(() => assertDatabaseAddress('127.0.0.1')).not.toThrow();
  });
});

it('opens AWS RDS with the engine that was chosen, and older connections as PostgreSQL', () => {
  const { resolveAdapter } = jest.requireActual('../src/domains/databases/adapters');
  const rds = { endpoint: 'db.example', username: 'ad@min', password: 'p/w' };
  const open = (config: object) => resolveAdapter('AWS RDS', { ...rds, ...config });
  expect(open({}).url.href).toBe('postgresql://ad%40min:p%2Fw@db.example:5432/postgres');
  expect(open({ engine: 'mysql', dbName: 'shop' }).url.href).toBe('mysql://ad%40min:p%2Fw@db.example:3306/shop');
});

describe('errors of a database', () => {
  const error = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});
  it.each([
    [error('password authentication failed for user "x"', '28P01'), 'user name or password'],
    [error("Access denied for user 'x'@'1.2.3.4'", 'ER_ACCESS_DENIED_ERROR'), 'user name or password'],
    [error('connect ECONNREFUSED 1.2.3.4:5432', 'ECONNREFUSED'), 'refused the connection'],
    [error('getaddrinfo ENOTFOUND db', 'ENOTFOUND'), 'no server with this name'],
    [error('canceling statement due to statement timeout', '57014'), '15 seconds'],
    [error('cannot execute INSERT in a read-only transaction', '25006'), 'would change data'],
    [Object.assign(new Error('Server selection timed out'), { reason: { servers: new Map([['a', { error: error('bad', 'ECONNREFUSED') }]]) } }), 'refused the connection'],
    [error('connect ENETUNREACH 2a05::1:5432', 'ENETUNREACH'), 'only works over IPv6'],
    [error('x is not a public address', 'ENOTPUBLIC'), 'private network'],
    [error('ORA-14551: cannot perform a DML operation inside a query', 'ORA-14551'), 'would change data'],
    [error('ORA-22849: Type CLOB is not supported', 'ORA-22849'), 'cannot sort or filter'],
  ])('%s', (err, message) => expect(toDatabaseError(err)).toMatchObject({ statusCode: 422, message: expect.stringContaining(message) }));

  it('tells a locked table and a cut connection from a wrong address', () => {
    expect((toDatabaseError(Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' })) as Error).message).toContain('locked a table');
    expect((toDatabaseError(Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' })) as Error).message).toContain('closed the connection');
  });

  it('never repeats a password and leaves our own mistakes alone', () => {
    expect((toDatabaseError(error('cannot use postgres://me:secret@host/db')) as Error).message).not.toContain('secret');
    const bug = new TypeError('x is undefined');
    expect(toDatabaseError(bug)).toBe(bug);
  });
});

describe('requests', () => {
  const body = { connectionId: 'c', dbName: 'd', collectionName: 't' };

  it('passes page, order and filter on, and closes what it opened', async () => {
    mockAdapter.queryRows.mockResolvedValue({ rows: [{ a: 1 }], columns: [{ name: 'a' }], hasMore: true, searchable: true });
    const { json } = await call(listDocuments, { body: { ...body, offset: 50, sort: { column: 'a', descending: true }, filter: { column: 'a', text: '1' } } });
    expect(json).toEqual({ documents: [{ a: 1 }], columns: [{ name: 'a' }], hasMore: true, searchable: true });
    expect(mockAdapter.queryRows).toHaveBeenCalledWith('d', 't', { limit: 50, offset: 50, sort: { column: 'a', descending: true }, filter: { column: 'a', text: '1' } });
    expect(mockAdapter.close).toHaveBeenCalledTimes(1);
  });

  it.each([{ offset: -1 }, { offset: 1.5 }, { offset: 1e9 }, { offset: '0' }, { collectionName: { $ne: 1 } }, { sort: { column: 5 } }, { filter: { column: 'a', text: '' } }])(
    'refuses %j',
    async (change) => {
      const { error } = await call(listDocuments, { body: { ...body, ...change } });
      expect(error).toBeInstanceOf(ValidationError);
      expect(mockAdapter.queryRows).not.toHaveBeenCalled();
    }
  );

  it('returns row counts, kinds and whether the list was cut', async () => {
    mockAdapter.listTables.mockResolvedValue({ tables: [{ name: 't', type: 'view' }], truncated: true });
    expect((await call(listCollections, { query: { connectionId: 'c', dbName: 'd', search: 'x' } })).json).toEqual({ collections: [{ name: 't', type: 'view' }], truncated: true });
    expect(mockAdapter.listTables).toHaveBeenCalledWith('d', 'x');
  });

  it('answers a failed test with the reason, not with an error', async () => {
    mockAdapter.ping.mockRejectedValue(Object.assign(new Error('nope'), { code: 'ECONNREFUSED' }));
    const { json } = await call(testConnection, { body: { provider: 'Redis', config: {} } });
    expect(json).toEqual({ ok: false, message: expect.stringContaining('refused the connection') });
    mockAdapter.ping.mockResolvedValue({ encrypted: true });
    expect((await call(testConnection, { body: { provider: 'Redis', config: {} } })).json).toMatchObject({ ok: true, encrypted: true });
  });

  it('says so when the connection is not theirs', async () => {
    mockRow.data = null;
    expect((await call(getStats, { query: { connectionId: 'c' } })).error).toMatchObject({ statusCode: 404 });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it('checks a database of theirs only, and only kinds it knows', async () => {
    const query = { connectionId: 'c', dbName: 'shop' };
    expect((await call(getCheckUp, { query })).error.message).toContain('works with PostgreSQL');
    expect((await call(getCheckUp, { query: { connectionId: 'c' } })).error).toBeInstanceOf(ValidationError);
    mockRow.data = null;
    expect((await call(getCheckUp, { query })).error).toMatchObject({ statusCode: 404 });
  });

  it('gives up on a database that never answers', async () => {
    await expect(withDeadline(new Promise(() => undefined), 10)).rejects.toMatchObject({ code: 'ER_QUERY_TIMEOUT' });
  });
});
