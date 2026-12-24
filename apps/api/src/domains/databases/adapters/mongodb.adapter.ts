/**
 * MongoDB, using the official driver.
 */

import { ValidationError } from '@servx/errors';
import { MongoClient, type Document, type Sort } from 'mongodb';

import { assertDatabaseAddress, databaseSocketOptions, privateDatabasesAllowed } from '../../../utils/publicNetwork';
import { mapWithConcurrency } from '../../exposure/discovery';
import type { AdapterDatabase, AdapterTable, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { CONNECT_TIMEOUT_MS, QUERY_TIMEOUT_MS, toPage, toPlain } from './shared';

const MAX_COLLECTIONS = 2000;
/** Counting is one request per collection. */
const MAX_COUNTED = 200;

/** A member of the cluster, as "host:port". */
function assertMember(address: string): void {
  if (/\.sock$/.test(address) && !privateDatabasesAllowed()) assertDatabaseAddress('127.0.0.1');
  assertDatabaseAddress(address.replace(/:\d+$/, ''));
}

/** Checks the address and creates a client that is not connected yet. */
export function createMongoClient(uri: unknown): MongoClient {
  const text = String(uri ?? '').trim();
  if (!/^mongodb(\+srv)?:\/\//i.test(text)) {
    throw new ValidationError('The address must start with mongodb:// or mongodb+srv://.');
  }
  // These read files of the ServX server, use its cloud identity, or go through another machine
  if (/[?&](proxy\w+|tls\w*file|ssl\w*(cert|key|ca|file))=/i.test(text) || /[?&]authMechanism=(MONGODB-(AWS|OIDC)|GSSAPI)/i.test(text)) {
    throw new ValidationError('ServX supports sign-in with a user name and password, without certificate files or a proxy.');
  }
  let client: MongoClient;
  try {
    client = new MongoClient(text, {
      appName: 'ServX',
      serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS,
      connectTimeoutMS: CONNECT_TIMEOUT_MS,
      socketTimeoutMS: QUERY_TIMEOUT_MS + 3000,
      maxPoolSize: 5,
      ...databaseSocketOptions(),
    });
  } catch (err: any) {
    throw new ValidationError(`This address is not valid: ${err.message}. Special characters in the password have to be percent-encoded.`);
  }
  client.options.hosts.forEach((host) => assertMember(host.toString()));
  return client;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class MongoDbAdapter implements IDbAdapter {
  constructor(private readonly config: Record<string, unknown>) {
    // Refuses an unusable address before it is saved
    createMongoClient(config.connectionUri);
  }

  private async withClient<T>(fn: (client: MongoClient) => Promise<T>): Promise<T> {
    const client = createMongoClient(this.config.connectionUri);
    // The first server names the others: those must not lead into the network of ServX either
    let refused: unknown;
    client.on('serverOpening', ({ address }) => {
      try {
        assertMember(address);
      } catch (err) {
        refused = err;
        client.close().catch(() => undefined);
      }
    });
    try {
      await client.connect();
      return await fn(client);
    } catch (err) {
      throw refused ?? err;
    } finally {
      client.close().catch(() => undefined);
    }
  }

  async listDatabases(): Promise<AdapterDatabase[]> {
    return this.withClient(async (client) => {
      try {
        const { databases } = await client.db().admin().listDatabases({ maxTimeMS: QUERY_TIMEOUT_MS });
        return databases
          .map((db) => ({ name: db.name, sizeOnDisk: Number(db.sizeOnDisk ?? 0), isDefault: db.name === client.options.dbName }))
          .sort((a, b) => a.name.localeCompare(b.name));
      } catch (err: any) {
        // A user of one database may not list the others, but the address names their own
        if (err.codeName === 'Unauthorized' && client.options.dbName !== 'test') return [{ name: client.options.dbName, isDefault: true }];
        throw err;
      }
    });
  }

  async listTables(dbName: string, search = ''): Promise<TableList> {
    return this.withClient(async (client) => {
      const db = client.db(dbName);
      const all = await db.listCollections({}, { nameOnly: true, authorizedCollections: true }).toArray();
      const found = all.filter((c) => c.name.toLowerCase().includes(search.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
      const tables = found.slice(0, MAX_COLLECTIONS).map((c): AdapterTable => ({ name: c.name, type: c.type === 'view' ? 'view' : 'collection' }));

      await mapWithConcurrency(tables.filter((t) => t.type === 'collection').slice(0, MAX_COUNTED), 5, async (table) => {
        const count = await db.collection(table.name).estimatedDocumentCount({ maxTimeMS: 2000 }).catch(() => undefined);
        if (count !== undefined) table.rowCount = count;
      });
      return { tables, truncated: found.length > MAX_COLLECTIONS };
    });
  }

  async queryRows(dbName: string, table: string, query: RowQuery): Promise<RowPage> {
    return this.withClient(async (client) => {
      const field = (name: string): Document => ({ $getField: { field: { $literal: name }, input: '$$ROOT' } });
      const filter: Document = query.filter
        ? {
            $expr: {
              $regexMatch: {
                input: { $convert: { input: field(query.filter.column), to: 'string', onError: '', onNull: '' } },
                regex: escapeRegex(query.filter.text),
                options: 'i',
              },
            },
          }
        : {};
      const sort: Sort = query.sort ? [[query.sort.column, query.sort.descending ? -1 : 1]] : [];
      // The id keeps pages from repeating or skipping documents
      if (query.sort?.column !== '_id') (sort as [string, 1][]).push(['_id', 1]);

      const cursor = client
        .db(dbName)
        .collection(table)
        .find(filter, { sort, skip: query.offset, limit: query.limit + 1, maxTimeMS: QUERY_TIMEOUT_MS, allowDiskUse: true, batchSize: 20 });
      // Cut one by one: a page of the largest documents would not fit in memory
      const rows: unknown[] = [];
      for await (const doc of cursor) rows.push(toPlain(doc));
      return toPage(rows, query);
    });
  }

  async ping(): Promise<{ encrypted: boolean }> {
    return this.withClient(async (client) => {
      // `ping` answers without signing in; this does not
      await client.db().command({ connectionStatus: 1 });
      return { encrypted: Boolean(client.options.tls) };
    });
  }

  async getStats(): Promise<DbStats> {
    return this.withClient(async (client) => {
      const admin = client.db().admin();
      const [info, status] = await Promise.all([
        admin.command({ buildInfo: 1 }).catch(() => ({}) as Document),
        // Only for users with monitoring rights
        admin.command({ serverStatus: 1 }).catch(() => ({}) as Document),
      ]);
      return {
        version: info.version,
        uptime: status.uptime === undefined ? undefined : Math.round(Number(status.uptime)),
        totalConnections: status.connections?.current,
        memoryUsedBytes: status.mem?.resident ? status.mem.resident * 1024 * 1024 : undefined,
        queryCount: status.opcounters?.query === undefined ? undefined : Number(status.opcounters.query),
      };
    });
  }
}
