import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { BSON } from 'mongodb';

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: {} }));

import { BrokenFile, differences, keyOf, MongoReader, MySqlReader, PostgresReader, type Counts, type Reader } from '../src/domains/backups/counts';
import { nextRun, readSchedule } from '../src/domains/backups/schedule';
import { read, readPlace, remove, sign, StorageError, tryOut, upload, type Store } from '../src/domains/backups/storage';
import { asTrouble, type TroubleRow } from '../src/domains/backups/events';
import { compose } from '../src/domains/alerts/message';

/** The same dump, cut into pieces of every size a stream could bring. */
function countedIn(make: () => Reader, dump: Buffer): Counts {
  const whole = make();
  whole.push(dump);
  const expected = whole.end();
  for (const size of [1, 2, 3, 7, 64, 1000]) {
    const reader = make();
    for (let at = 0; at < dump.length; at += size) reader.push(dump.subarray(at, at + size));
    expect([...reader.end()]).toEqual([...expected]);
  }
  return expected;
}

describe('counting what is in a file', () => {
  it('PostgreSQL: rows, empty tables, odd names, and rows that look like commands', () => {
    const dump = Buffer.from(
      [
        '-- PostgreSQL database dump', 'SET client_encoding = \'UTF8\';', '',
        'COPY public.orders (id, note) FROM stdin;', '1\tone', '2\tline\\nbreak', '3\t\\\\.', '', 'COPY public.empty (id) FROM stdin;', '\\.', '',
        'COPY public.empty (id) FROM stdin;', '\\.', '',
        'COPY "Odd ""S"."Tab.le, (x)" ("Col ""1") FROM stdin;', '1', '\\.', '',
        'COPY public.nocols  FROM stdin;', '', '', '\\.', '-- done', '',
      ].join('\n')
    );
    expect([...countedIn(() => new PostgresReader(), dump)]).toEqual([
      [keyOf('public', 'orders'), 5], [keyOf('public', 'empty'), 0], [keyOf('Odd "S', 'Tab.le, (x)'), 1], [keyOf('public', 'nocols'), 2],
    ]);
  });

  it('PostgreSQL: an end in the middle of a table', () => {
    const reader = new PostgresReader();
    reader.push(Buffer.from('COPY public.orders (id) FROM stdin;\n1\n2\n'));
    expect(() => reader.end()).toThrow(BrokenFile);
  });

  const mysql = [
    '-- MySQL dump', 'CREATE TABLE `n` (', '  `id` int', ');', "INSERT INTO `n` VALUES (1,'a (b); it\\'s'),(2,'x\\\\'),(3,_binary '\\0;(\\'');",
    'INSERT INTO `n` VALUES', "(4,'c'),", "(5,'''');", 'CREATE TABLE `a``b` (', ');', 'INSERT INTO `a``b` (`id`, `t (x)`) VALUES (1,st_geom(2,(3)));',
    'CREATE TABLE `log` (', ');', 'DELIMITER ;;', '/*!50003 CREATE TRIGGER t AFTER INSERT ON n FOR EACH ROW BEGIN', "INSERT INTO `log` VALUES (1),(2);", 'END */;;', 'DELIMITER ;',
    'USE `other`;', 'CREATE TABLE `n` (', ');', 'INSERT INTO `n` VALUES (1);', '-- Dump completed on 2026-12-27  1:00:00', '',
  ];
  it('MySQL: rows in long statements, texts with brackets, and bodies of triggers', () => {
    expect([...countedIn(() => new MySqlReader('shop'), Buffer.from(mysql.join('\n')))]).toEqual([
      [keyOf('shop', 'n'), 5], [keyOf('shop', 'a`b'), 1], [keyOf('shop', 'log'), 0], [keyOf('other', 'n'), 1],
    ]);
  });

  it('MySQL: a file without its last line', () => {
    const reader = new MySqlReader('shop');
    reader.push(Buffer.from(mysql.slice(0, 12).join('\n')));
    expect(() => reader.end()).toThrow(BrokenFile);
  });

  const end = Buffer.from([255, 255, 255, 255]);
  const doc = (value: object) => Buffer.from(BSON.serialize(value));
  const block = (db: string, collection: string, docs: object[], EOF = false) => [doc({ db, collection, EOF, CRC: 0 }), ...docs.map(doc), end];
  const mongo = [
    Buffer.from([0x6d, 0xe2, 0x99, 0x81]), doc({ version: '0.1' }),
    doc({ db: 'shop', collection: 'orders', metadata: '{}' }), doc({ db: 'shop', collection: 'empty', metadata: '{}' }), end,
    ...block('shop', 'orders', [{ a: 1 }, { a: 'x'.repeat(500) }]), ...block('shop', 'empty', [], true), ...block('shop', 'orders', [{}]), ...block('shop', 'orders', [], true),
  ];
  it('MongoDB: documents of collections that take turns', () => {
    expect([...countedIn(() => new MongoReader(), Buffer.concat(mongo))]).toEqual([[keyOf('shop', 'orders'), 3], [keyOf('shop', 'empty'), 0]]);
  });

  it('MongoDB: a file that ends early, between two blocks too', () => {
    for (const missing of [1, 2]) {
      const reader = new MongoReader();
      reader.push(Buffer.concat(mongo.slice(0, -missing)));
      expect(() => reader.end()).toThrow(BrokenFile);
    }
    expect(() => new MongoReader().push(Buffer.from('nothing'))).toThrow(BrokenFile);
  });
});

describe('comparing with the database', () => {
  const counts = (o: Record<string, number>): Counts => new Map(Object.entries(o).map(([name, n]) => [keyOf('public', name), n]));
  it('asks for every row when both show the same moment', () => {
    expect(differences(counts({ a: 5, b: 0, extra: 1 }), { exact: true, tables: counts({ a: 5, b: 0 }) })).toEqual([]);
    expect(differences(counts({ a: 4 }), { exact: true, tables: counts({ a: 5, b: 0 }) })).toEqual(['a has 4 rows in the file and 5 in the database.', 'b is missing.']);
  });
  it('allows for what was written meanwhile when they do not', () => {
    const tables = counts({ a: 1000, gone: 5 });
    expect(differences(counts({ a: 985 }), { exact: false, tables, after: counts({ a: 1000 }) })).toEqual([]);
    expect(differences(counts({ a: 1500 }), { exact: false, tables, after: counts({ a: 2000 }) })).toEqual([]);
    expect(differences(counts({ a: 900 }), { exact: false, tables, after: counts({ a: 1000 }) })).toHaveLength(1);
    expect(differences(counts({ a: 0 }), { exact: false, tables, after: counts({ a: 1000 }) })).toHaveLength(1);
  });
  it('names three tables and counts the rest', () => {
    const list = differences(new Map(), { exact: true, tables: counts({ a: 1, b: 1, c: 1, d: 1, e: 1 }) });
    expect(list).toHaveLength(4);
    expect(list[3]).toBe('And 2 more tables differ.');
  });
});

describe('the next time', () => {
  const at = (s: string) => Date.parse(s);
  const daily = { every: 'day' as const, weekday: 0, hour: 3, time_zone: 'Europe/Berlin' };
  it('follows the clock of the user', () => {
    expect(nextRun(daily, at('2026-01-10T01:59:59Z')).toISOString()).toBe('2026-01-10T02:00:00.000Z');
    expect(nextRun(daily, at('2026-01-10T02:00:00Z')).toISOString()).toBe('2026-01-11T02:00:00.000Z');
    expect(nextRun({ ...daily, time_zone: 'Asia/Kolkata' }, at('2026-01-10T00:00:00Z')).toISOString()).toBe('2026-01-10T21:30:00.000Z');
    expect(nextRun({ ...daily, hour: 23, time_zone: 'Pacific/Honolulu' }, at('2026-01-10T00:00:00Z')).toISOString()).toBe('2026-01-10T09:00:00.000Z');
  });
  it('stays at the same hour when summer time begins and ends', () => {
    expect(nextRun(daily, at('2026-03-28T12:00:00Z')).toISOString()).toBe('2026-03-29T01:00:00.000Z');
    expect(nextRun(daily, at('2026-10-24T12:00:00Z')).toISOString()).toBe('2026-10-25T02:00:00.000Z');
    // 2:30 does not exist that night, nor does 2:00; it must still move on
    const gap = nextRun({ ...daily, hour: 2 }, at('2026-03-28T12:00:00Z')).getTime();
    expect(Math.abs(gap - at('2026-03-29T01:00:00Z'))).toBeLessThanOrEqual(60 * 60_000);
    expect(nextRun({ ...daily, hour: 2 }, gap).toISOString()).toBe('2026-03-30T00:00:00.000Z');
  });
  it('finds the day of the week', () => {
    // A Sunday in Berlin that is still Saturday in UTC
    expect(nextRun({ ...daily, every: 'week', weekday: 0, hour: 0 }, at('2026-01-07T12:00:00Z')).toISOString()).toBe('2026-01-10T23:00:00.000Z');
  });
  it('refuses what is no schedule', () => {
    const good = { every: 'day', hour: 3, timeZone: 'UTC' };
    expect(readSchedule(good)).toEqual({ every: 'day', weekday: 0, hour: 3, time_zone: 'UTC' });
    for (const bad of [{ every: 'hour' }, { hour: 24 }, { hour: '3' }, { hour: 1.5 }, { weekday: 7 }, { timeZone: 'Mars/Base' }, { timeZone: '' }]) {
      expect(() => readSchedule({ ...good, ...bad })).toThrow();
    }
  });
});

describe('the storage', () => {
  it('signs as Amazon describes it', () => {
    // From "Signature Calculations for the Authorization Header" in the S3 API reference, with the headers ServX signs
    const keys = { region: 'us-east-1', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
    const headers = sign(keys, 'GET', new URL('https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J'), Buffer.alloc(0), new Date('2013-05-24T00:00:00Z'));
    expect(headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, ' +
        'Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7'
    );
  });

  it('reads the addresses as each storage shows them', () => {
    const id = 'a'.repeat(32);
    const bucket = 'my-backups';
    expect(readPlace({ kind: 's3', region: ' eu-central-1 ', bucket })).toEqual({ kind: 's3', endpoint: null, region: 'eu-central-1', bucket });
    for (const endpoint of [id, `https://${id}.r2.cloudflarestorage.com`, `https://${id}.r2.cloudflarestorage.com/my-backups`]) {
      expect(readPlace({ kind: 'r2', endpoint, bucket })).toEqual({ kind: 'r2', endpoint: `https://${id}.r2.cloudflarestorage.com`, region: 'auto', bucket });
    }
    expect(readPlace({ kind: 'r2', endpoint: `https://${id}.eu.r2.cloudflarestorage.com`, bucket }).endpoint).toBe(`https://${id}.eu.r2.cloudflarestorage.com`);
    expect(readPlace({ kind: 'b2', endpoint: 's3.us-east-005.backblazeb2.com', bucket })).toMatchObject({ endpoint: 'https://s3.us-east-005.backblazeb2.com', region: 'us-east-005' });
    expect(readPlace({ kind: 'other', endpoint: 'https://x.storage.supabase.co/storage/v1/s3/', region: 'eu-west-1', bucket }).endpoint).toBe('https://x.storage.supabase.co/storage/v1/s3');
    for (const bad of [{ kind: 'r2', endpoint: 'https://r2.cloudflarestorage.com.evil.com' }, { kind: 'b2', endpoint: 's3.x.backblazeb2.com.evil.com' }, { kind: 's3', region: 'x.evil.com/' }, { kind: 'other', endpoint: 'https://u:p@x.com' }, { kind: 'x' }]) {
      expect(() => readPlace({ bucket, ...bad })).toThrow();
    }
    expect(() => readPlace({ kind: 's3', region: 'eu-central-1', bucket: '../other' })).toThrow('not the name');
  });

  // A small storage that keeps what it is sent, and fails when told to
  const files = new Map<string, Buffer>();
  const parts = new Map<number, Buffer>();
  let asked: string[] = [];
  let answer: ((method: string, url: URL) => [number, string] | undefined) | undefined;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    const body: Buffer[] = [];
    req.on('data', (c) => body.push(c)).on('end', () => {
      const data = Buffer.concat(body);
      const { searchParams: q, pathname } = url;
      asked.push(`${req.method} ${[...q.keys()].join()} ${data.length}`);
      const made = answer?.(req.method!, url);
      if (made) return void res.writeHead(made[0]).end(made[1]);
      if (q.has('uploads')) return void res.end('<R><UploadId>up~1</UploadId></R>');
      if (q.has('partNumber')) parts.set(Number(q.get('partNumber')), data);
      else if (req.method === 'POST') files.set(pathname, Buffer.concat([...parts.values()]));
      else if (req.method === 'PUT') files.set(pathname, data);
      else if (req.method === 'DELETE') {
        if (q.has('uploadId')) parts.clear();
        else files.delete(pathname);
      }
      else return void (files.has(pathname) ? res.end(files.get(pathname)) : res.writeHead(404).end('<Code>NoSuchKey</Code>'));
      res.setHeader('ETag', `"${data.length}"`);
      res.end();
    });
  });
  let store: Store;
  beforeAll(async () => {
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    store = { kind: 'other', endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, region: 'x', bucket: 'b', accessKeyId: 'key', secretAccessKey: 'hidden-secret' };
  });
  afterAll(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));

  const MB = 1024 ** 2;
  async function* source(sizes: number[], error?: Error) {
    for (const [i, size] of sizes.entries()) yield Buffer.alloc(size, i + 1);
    if (error) throw error;
  }
  const all = async (stream: AsyncIterable<Buffer>) => { const list: Buffer[] = []; for await (const c of stream) list.push(c); return Buffer.concat(list); };

  it('sends a small file at once and a large one in equal parts', async () => {
    asked = [];
    const small = await upload(store, 'small', source([5, 5]), { maxBytes: MB });
    expect(small.bytes).toBe(10);
    expect(asked).toEqual(['PUT  10']);

    asked = [];
    const started = jest.fn(async () => undefined);
    await upload(store, 'large', source([3 * MB, 9 * MB, 5 * MB]), { maxBytes: 100 * MB, onStart: started });
    expect(asked.map((a) => a.replace(/^POST uploadId \d+/, 'POST uploadId'))).toEqual(['POST uploads 0', `PUT partNumber,uploadId ${8 * MB}`, `PUT partNumber,uploadId ${8 * MB}`, `PUT partNumber,uploadId ${MB}`, 'POST uploadId']);
    expect(started).toHaveBeenCalledWith('up~1');
    expect((await all(read(store, 'large'))).equals(await all(source([3 * MB, 9 * MB, 5 * MB])))).toBe(true);
  });

  it('leaves nothing behind when the dump fails or is too large', async () => {
    for (const [stream, message] of [[source([9 * MB], new Error('pg_dump failed')), 'pg_dump failed'], [source([9 * MB, 9 * MB]), 'larger than']] as const) {
      asked = [];
      await expect(upload(store, 'half', stream, { maxBytes: 10 * MB })).rejects.toThrow(message);
      expect(asked.at(-1)).toBe('DELETE uploadId 0');
      expect(files.has('/b/half')).toBe(false);
    }
    asked = [];
    await expect(upload(store, 'half', source([5], new Error('pg_dump failed')), { maxBytes: MB })).rejects.toThrow('pg_dump failed');
    await expect(upload(store, 'half', source([]), { maxBytes: MB })).rejects.toThrow('empty');
    expect(asked).toEqual([]);
  });

  it('tries a part again after a hiccup, and says what the storage refuses', async () => {
    let failures = 1;
    answer = (method) => (method === 'PUT' && failures-- > 0 ? [503, '<Code>SlowDown</Code>'] : undefined);
    expect((await upload(store, 'again', source([10]), { maxBytes: MB })).bytes).toBe(10);
    for (const [status, code, words] of [[403, 'AccessDenied', 'may not write'], [403, 'SignatureDoesNotMatch', 'secret key'], [404, 'NoSuchBucket', 'no bucket'], [301, 'PermanentRedirect', 'another region'], [403, 'AccessDenied</Code><Message>Transaction cap exceeded</Message><Code>', 'full']] as const) {
      answer = () => [status, `<Error><Code>${code}</Code></Error>`];
      const err = await upload(store, 'x', source([10]), { maxBytes: MB }).catch((e) => e);
      expect(err).toBeInstanceOf(StorageError);
      expect(err.message).toContain(words);
      expect(JSON.stringify(err) + err.stack).not.toContain('hidden-secret');
    }
    answer = undefined;
  });

  it('finds out what a key may do', async () => {
    expect(await tryOut(store)).toEqual({ read: true, remove: true });
    answer = (method) => (method === 'PUT' ? undefined : [403, '<Code>AccessDenied</Code>']);
    expect(await tryOut(store)).toEqual({ read: false, remove: false });
    // A bucket that keeps its files for a time
    answer = (method) => (method === 'DELETE' ? [400, '<Code>InvalidRequest</Code>'] : undefined);
    expect(await tryOut(store)).toEqual({ read: true, remove: false });
    answer = undefined;
    await expect(remove(store, 'never-there', null)).resolves.toBeUndefined();
  });

  it('only hides a file when its key may not delete the version', async () => {
    asked = [];
    answer = (method, url) => (url.searchParams.has('versionId') ? [403, '<Code>AccessDenied</Code>'] : undefined);
    await remove(store, 'small', 'v1');
    expect(asked).toEqual(['DELETE versionId 0', 'DELETE  0']);
    answer = undefined;
  });
});

describe('telling about it', () => {
  const row: TroubleRow = { id: 'r1', plan_id: 'p1', user_id: 'u', state: 'failed', ended_at: '2026-12-27T03:00:00Z', note: 'The database refused the user name or password.', resolved_at: null, backup_plans: { db_vault: { name: 'Shop' } } };
  it('says what happened to which database', () => {
    expect(compose('failed', [asTrouble(row)])).toMatchObject({ title: 'Shop could not be backed up', url: expect.stringContaining('/backups?plan=p1') });
    expect(compose('failed', [asTrouble({ ...row, state: 'ok', note: 'orders is missing.' })])).toMatchObject({ title: 'The backup of Shop is not right', items: [{ cause: 'orders is missing.' }] });
    expect(compose('fixed', [asTrouble({ ...row, resolved_at: '2026-12-28T03:00:00Z' })]).title).toBe('Shop is backed up again');
    expect(compose('failed', [asTrouble(row), asTrouble({ ...row, id: 'r2' })])).toMatchObject({ title: '2 backups need attention', url: expect.stringMatching(/\/backups$/) });
  });
});
