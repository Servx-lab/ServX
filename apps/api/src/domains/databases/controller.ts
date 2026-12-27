import type { NextFunction, Request, Response } from 'express';

import { isAppError, ValidationError } from '@servx/errors';
import type { UserConnectionProvider } from '@servx/types';

import { resolveConnectionOwner } from '../admin/service';
import type { IDbAdapter, RowQuery } from './adapters/base.adapter';
import { checkDatabase } from './checkup';
import { getDecryptedConfig, withDatabase } from './service';

const PAGE_SIZE = 50;
/** Databases read and drop every row before the page, so far pages get slow; a filter finds them faster. */
const MAX_OFFSET = 10_000;

/** Names and texts come from the request: anything but a text of normal length is refused. */
function text(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value || value.length > 1000) throw new ValidationError(`${name} is required`);
  return value;
}

function rowQuery(body: any): RowQuery {
  const offset = body.offset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET) {
    throw new ValidationError(`Only the first ${MAX_OFFSET.toLocaleString('en-US')} rows can be paged through. Use a filter to find later ones.`);
  }
  return {
    limit: PAGE_SIZE,
    offset,
    ...(body.sort ? { sort: { column: text(body.sort.column, 'sort.column'), descending: body.sort.descending === true } } : {}),
    ...(body.filter ? { filter: { column: text(body.filter.column, 'filter.column'), text: text(body.filter.text, 'filter.text') } } : {}),
  };
}

/** Works on a saved connection: the user's own, or one a team owner shared with them. */
async function withConnection<T>(userId: string, connectionId: string, work: (adapter: IDbAdapter) => Promise<T>): Promise<T> {
  const ownerUid = await resolveConnectionOwner(userId, connectionId, 'database');
  const { provider, config } = await getDecryptedConfig(connectionId, ownerUid);
  return withDatabase(provider, config, work);
}

type Handler = (userId: string, req: Request) => Promise<unknown>;

const handle = (handler: Handler) => async (req: any, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.json(await handler(req.user.uid, req));
  } catch (err) {
    next(err);
  }
};

export const listDatabases = handle(async (userId, req) => ({
  databases: await withConnection(userId, text(req.query.connectionId, 'connectionId'), (db) => db.listDatabases()),
}));

export const listCollections = handle(async (userId, req) => {
  const dbName = text(req.query.dbName, 'dbName');
  const search = req.query.search ? text(req.query.search, 'search') : '';
  const { tables, truncated = false } = await withConnection(userId, text(req.query.connectionId, 'connectionId'), (db) => db.listTables(dbName, search));
  return { collections: tables, truncated };
});

export const listDocuments = handle(async (userId, { body }) => {
  const dbName = text(body.dbName, 'dbName');
  const table = text(body.collectionName, 'collectionName');
  const query = rowQuery(body);
  const { rows, ...page } = await withConnection(userId, text(body.connectionId, 'connectionId'), (db) => db.queryRows(dbName, table, query));
  return { documents: rows, ...page };
});

/** Answers "it does not work, because…" as a normal result: that is what the user asked. */
export const testConnection = handle(async (userId, { body }) => {
  const start = Date.now();
  try {
    const { encrypted } = body.connectionId
      ? await withConnection(userId, text(body.connectionId, 'connectionId'), (db) => db.ping())
      : await withDatabase(text(body.provider, 'provider') as UserConnectionProvider, body.config ?? {}, (db) => db.ping());
    return { ok: true, encrypted, latencyMs: Date.now() - start };
  } catch (err) {
    if (isAppError(err) && err.statusCode < 500) return { ok: false, message: err.message };
    throw err;
  }
});

export const getStats = handle(async (userId, req) => ({
  stats: await withConnection(userId, text(req.query.connectionId, 'connectionId'), (db) => db.getStats()),
}));

export const getCheckUp = handle(async (userId, req) => {
  const dbName = text(req.query.dbName, 'dbName');
  return withConnection(userId, text(req.query.connectionId, 'connectionId'), (db) => checkDatabase(db, dbName));
});
