/**
 * redis.adapter.ts
 * Adapter for Redis connections using the `redis` (node-redis v4) package.
 */

import { createClient } from 'redis';
import type { IDbAdapter, AdapterDatabase, AdapterTable, DbStats } from './base.adapter';

interface RedisConfig {
  connectionUri?: string;
  url?: string;
  password?: string;
}

type RedisClient = ReturnType<typeof createClient>;

export class RedisAdapter implements IDbAdapter {
  private readonly url: string;
  private readonly password?: string;

  constructor(config: Record<string, unknown>) {
    const c = config as RedisConfig;
    const url = c.connectionUri || c.url;
    if (!url) {
      throw new Error('Redis adapter requires a connectionUri (e.g. redis://host:6379)');
    }
    this.url = url;
    this.password = c.password;
  }

  private async withClient<T>(fn: (client: RedisClient) => Promise<T>, dbName?: string): Promise<T> {
    const client = createClient({
      url: this.url,
      password: this.password,
      socket: { connectTimeout: 5000, reconnectStrategy: false },
    });
    // Without a listener a dropped connection would crash the API process
    client.on('error', (err) => console.warn('[RedisAdapter]', err.message));

    await client.connect();
    try {
      if (dbName) await client.select(parseInt(dbName.replace('db', ''), 10) || 0);
      return await fn(client as RedisClient);
    } finally {
      client.destroy();
    }
  }

  /**
   * Redis logical DBs are numbered 0–15 (default). We list the ones that have keys.
   */
  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.withClient(async (client) => {
      const info = (await client.info('keyspace')) as string;
      const databases: AdapterDatabase[] = [];

      const lines = info.split('\n');
      for (const line of lines) {
        const match = line.match(/^db(\d+):keys=(\d+)/);
        if (match) {
          databases.push({ name: `db${match[1]}`, sizeOnDisk: 0 });
        }
      }

      if (databases.length === 0) {
        databases.push({ name: 'db0' });
      }

      return databases;
    });
  }

  /**
   * List keys in a Redis DB index (e.g. "db0" → SELECT 0).
   * Returns up to 200 keys.
   */
  async listTables(dbName: string): Promise<AdapterTable[]> {
    return this.withClient(async (client) => {
      const keys: string[] = [];
      let cursor = '0';
      do {
        const result = await client.scan(cursor, { COUNT: 100, MATCH: '*' });
        cursor = result.cursor.toString();
        keys.push(...result.keys.map(k => k.toString()));
      } while (cursor !== '0' && keys.length < 200);

      return keys.slice(0, 200).map((key) => ({ name: key, type: 'key' }));
    }, dbName);
  }

  /**
   * Fetch values for up to `limit` keys from the given DB.
   */
  async queryRows(dbName: string, table: string, limit = 50): Promise<unknown[]> {
    return this.withClient(async (client) => {
      const keyType = await client.type(table);
      let value: unknown;

      switch (keyType) {
        case 'string':
          value = await client.get(table);
          break;
        case 'hash':
          value = await client.hGetAll(table);
          break;
        case 'list':
          value = await client.lRange(table, 0, limit - 1);
          break;
        case 'set':
          value = await client.sMembers(table);
          break;
        case 'zset':
          value = await client.zRangeWithScores(table, 0, limit - 1);
          break;
        default:
          value = `(type: ${keyType})`;
      }

      const ttl = await client.ttl(table);
      return [{ key: table, type: keyType, ttl, value }];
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
    });
  }

  async ping(): Promise<true> {
    await this.withClient(async (client) => {
      const pong = await client.ping();
      if (pong !== 'PONG') throw new Error('Unexpected Redis ping response');
    });
    return true;
  }

  async getStats(): Promise<DbStats> {
    return this.withClient(async (client) => {
      const info = (await client.info()) as string;
      const parse = (key: string): string | undefined => {
        const match = info.match(new RegExp(`^${key}:(.+)$`, 'm'));
        return match ? match[1].trim() : undefined;
      };

      return {
        version: parse('redis_version'),
        uptime: parse('uptime_in_seconds') ? parseInt(parse('uptime_in_seconds')!, 10) : undefined,
        totalConnections: parse('connected_clients') ? parseInt(parse('connected_clients')!, 10) : undefined,
        memoryUsedBytes: parse('used_memory') ? parseInt(parse('used_memory')!, 10) : undefined,
        extra: {
          role: parse('role'),
          usedMemoryHuman: parse('used_memory_human'),
          keyspaceHits: parse('keyspace_hits'),
          keyspaceMisses: parse('keyspace_misses'),
          totalCommandsProcessed: parse('total_commands_processed'),
        },
      };
    });
  }
}
