/**
 * Redis, using the `redis` package.
 */

import { isIP } from 'net';

import { NotFoundError } from '@servx/errors';
import { createClient, RESP_TYPES } from 'redis';

import { assertDatabaseAddress, databaseSocketOptions } from '../../../utils/publicNetwork';
import type { AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { CONNECT_TIMEOUT_MS, MAX_TEXT, parseConnectionUri, QUERY_TIMEOUT_MS, tlsMode, tlsOptions, toPage, toPlain, withDeadline } from './shared';

type RedisClient = ReturnType<typeof createClient>;

const MAX_KEYS = 500;
const SCAN_FOR_MS = 5000;

const duration = (seconds: number) => {
  for (const [size, unit] of [[86400, 'day'], [3600, 'hour'], [60, 'minute']] as const) {
    const n = Math.round(seconds / size);
    if (seconds >= size) return `${n} ${unit}${n === 1 ? '' : 's'}`;
  }
  return `${seconds} seconds`;
};

/** A stored value can be text or any bytes. */
function readable(data: Buffer, length: number): unknown {
  try {
    // `stream` accepts a character that was cut in half at the end
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data, { stream: true });
    return length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (${length.toLocaleString('en-US')} bytes)` : text;
  } catch {
    return length > data.length ? `${String(toPlain(data)).split(' (')[0]} (${length.toLocaleString('en-US')} bytes)` : toPlain(data);
  }
}

export class RedisAdapter implements IDbAdapter {
  private readonly url: URL;
  private readonly password?: string;

  constructor(config: Record<string, unknown>) {
    this.url = parseConnectionUri(config.connectionUri || config.url, ['redis:', 'rediss:']);
    this.password = typeof config.password === 'string' && config.password ? config.password : undefined;
  }

  private get database(): number {
    return Number(this.url.pathname.slice(1)) || 0;
  }

  private async withClient<T>(fn: (client: RedisClient) => Promise<T>, dbName?: string, deadline = QUERY_TIMEOUT_MS): Promise<T> {
    const { url } = this;
    const host = decodeURIComponent(url.hostname).replace(/^\[|\]$/g, '');
    assertDatabaseAddress(host);
    const mode = tlsMode(url);
    const client = createClient({
      username: decodeURIComponent(url.username) || undefined,
      password: this.password ?? (decodeURIComponent(url.password) || undefined),
      database: dbName ? Number(dbName.replace('db', '')) || 0 : this.database,
      socket: {
        host,
        port: Number(url.port) || 6379,
        connectTimeout: CONNECT_TIMEOUT_MS,
        reconnectStrategy: false,
        // Checked like in every other Redis client, unless the address says "sslmode=require"
        ...(url.protocol === 'rediss:' ? { tls: true, ...(isIP(host) ? {} : { servername: host }), ...tlsOptions(mode === 'prefer' ? 'verify' : mode) } : {}),
        ...databaseSocketOptions(),
      } as any,
    });
    // Without a listener a dropped connection would crash the API process
    client.on('error', (err) => console.warn('[RedisAdapter]', err.message));

    try {
      return await withDeadline(client.connect().then(() => fn(client as RedisClient)), deadline + CONNECT_TIMEOUT_MS);
    } finally {
      if (client.isOpen) client.destroy();
    }
  }

  /** The numbered databases that hold keys. */
  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.withClient(async (client) => {
      const numbers = new Set([this.database]);
      // Some hosts forbid INFO; the database of the address is then the only one known
      const info = await client.info('keyspace').catch(() => '');
      for (const [, n] of String(info).matchAll(/^db(\d+):/gm)) numbers.add(Number(n));
      return [...numbers].sort((a, b) => a - b).map((n) => ({ name: `db${n}`, isDefault: n === this.database }));
    });
  }

  /** Keys, up to a limit: a cache can hold millions. `search` looks through all of them. */
  async listTables(dbName: string, search = ''): Promise<TableList> {
    return this.withClient(async (client) => {
      const MATCH = search ? `*${search.replace(/[\\*?[\]]/g, '\\$&')}*` : '*';
      const stopAt = Date.now() + SCAN_FOR_MS;
      // SCAN may return a key twice
      const keys = new Set<string>();
      let cursor = '0';
      do {
        const page = await client.scan(cursor, { COUNT: 1000, MATCH });
        cursor = String(page.cursor);
        page.keys.forEach((key) => keys.add(String(key)));
      } while (cursor !== '0' && keys.size <= MAX_KEYS && Date.now() < stopAt);

      const tables = [...keys].slice(0, MAX_KEYS).sort((a, b) => a.localeCompare(b)).map((name) => ({ name, type: 'key' }));
      return { tables, truncated: cursor !== '0' || keys.size > MAX_KEYS };
    }, dbName);
  }

  async queryRows(dbName: string, key: string, query: RowQuery): Promise<RowPage> {
    return this.withClient(async (client) => {
      const { offset, limit } = query;
      const last = offset + limit; // one more than fits on the page
      const [type, ttl] = await Promise.all([client.type(key), client.ttl(key).then(Number)]);
      const page = (rows: unknown[], names: string[], size: string): RowPage => ({
        ...toPage(rows, query, names.map((name) => ({ name })), false),
        note: [type, size, ttl > 0 ? `expires in ${duration(ttl)}` : ''].filter(Boolean).join(' · '),
      });
      const count = (n: unknown, unit: string) => `${Number(n).toLocaleString('en-US')} ${unit}${Number(n) === 1 ? '' : 's'}`;

      switch (String(type)) {
        case 'none':
          throw new NotFoundError('This key no longer exists. It may have expired.');
        case 'string': {
          const length = Number(await client.strLen(key));
          const data = await client.withTypeMapping({ [RESP_TYPES.BLOB_STRING]: Buffer }).getRange(key, 0, MAX_TEXT * 4);
          return page([{ value: readable(data as unknown as Buffer, length) }], ['value'], count(length, 'byte'));
        }
        case 'list': {
          const items = await client.lRange(key, offset, last);
          return page(items.map((value, i) => ({ index: offset + i, value })), ['index', 'value'], count(await client.lLen(key), 'item'));
        }
        case 'zset': {
          const items = await client.zRangeWithScores(key, offset, last);
          return page(items.map(({ value, score }) => ({ member: value, score })), ['member', 'score'], count(await client.zCard(key), 'member'));
        }
        case 'stream': {
          // Newest first. A stream has no positions, so earlier pages are read again and dropped
          const items = await client.xRevRange(key, '+', '-', { COUNT: last + 1 });
          const rows = (items ?? []).slice(offset).map(({ id, message }: any) => ({ id, message: { ...message } }));
          return page(rows, ['id', 'message'], count(await client.xLen(key), 'entry').replace('entrys', 'entries'));
        }
        case 'hash':
        case 'set': {
          const isHash = String(type) === 'hash';
          // Same as SCAN: no positions, and a field may come twice
          const items = new Map<string, unknown>();
          let cursor = '0';
          do {
            if (isHash) {
              const part = await client.hScan(key, cursor, { COUNT: 500 });
              part.entries.forEach(({ field, value }) => items.set(String(field), { field, value }));
              cursor = String(part.cursor);
            } else {
              const part = await client.sScan(key, cursor, { COUNT: 500 });
              part.members.forEach((member) => items.set(String(member), { member }));
              cursor = String(part.cursor);
            }
          } while (cursor !== '0' && items.size <= last);
          const size = isHash ? count(await client.hLen(key), 'field') : count(await client.sCard(key), 'member');
          return page([...items.values()].slice(offset, last + 1), isHash ? ['field', 'value'] : ['member'], size);
        }
        default:
          return { ...page([], [], ''), note: `${type} · ServX cannot show this type yet` };
      }
    }, dbName);
  }

  /** Number of keys in the database the connection URI points at. */
  async countKeys(): Promise<number> {
    return this.withClient(async (client) => Number(await client.dbSize()));
  }

  /** Deletes every key in the database the connection URI points at. */
  async flush(): Promise<number> {
    return this.withClient(async (client) => {
      const keys = Number(await client.dbSize());
      await client.flushDb();
      return keys;
    }, undefined, 60_000);
  }

  async ping(): Promise<{ encrypted: boolean }> {
    return this.withClient(async (client) => {
      await client.ping();
      return { encrypted: this.url.protocol === 'rediss:' };
    });
  }

  async getStats(): Promise<DbStats> {
    return this.withClient(async (client) => {
      const info = String(await client.info());
      const read = (key: string) => new RegExp(`^${key}:(.+)$`, 'm').exec(info)?.[1].trim();
      const number = (key: string) => (read(key) === undefined ? undefined : Number(read(key)));
      return {
        version: read('redis_version'),
        uptime: number('uptime_in_seconds'),
        totalConnections: number('connected_clients'),
        memoryUsedBytes: number('used_memory'),
        queryCount: number('total_commands_processed'),
      };
    });
  }
}
