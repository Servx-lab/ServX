import { ValidationError } from '@servx/errors';

import type { AdapterColumn, RowPage, RowQuery } from './base.adapter';

export const CONNECT_TIMEOUT_MS = 8000;
export const QUERY_TIMEOUT_MS = 15_000;
/** Longer texts are cut: a page of rows is for looking at, not for exporting. */
export const MAX_TEXT = 2000;
const MAX_ITEMS = 200;

const cut = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (${text.length.toLocaleString('en-US')} characters)` : text);
const bytes = (data: Uint8Array) =>
  `0x${Buffer.from(data.subarray(0, 16)).toString('hex')}${data.length > 16 ? '…' : ''} (${data.length.toLocaleString('en-US')} bytes)`;

/** Turns what a driver returns into plain JSON that shows the value as it is stored, and stays small. */
export function toPlain(value: any, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return cut(value);
  if (typeof value === 'bigint') return value.toString();
  // JSON has no word for these and would write null
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  if (value instanceof Uint8Array) return bytes(value);

  // MongoDB's own types
  switch (value._bsontype) {
    case 'Long': {
      const number = value.toNumber();
      return Number.isSafeInteger(number) ? number : value.toString();
    }
    case 'Binary':
      return value.sub_type === 4 && value.position === 16 ? value.toUUID().toString() : bytes(value.buffer.subarray(0, value.position));
    case 'ObjectId':
    case 'Decimal128':
    case 'Timestamp':
      return value.toString();
    case 'Int32':
    case 'Double':
      return toPlain(value.valueOf());
    case undefined:
      break;
    default:
      return toPlain(value.toJSON?.() ?? String(value), depth + 1);
  }

  // Firestore's own types: timestamps, places and links to other documents
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  if (typeof value.path === 'string' && value.firestore) return value.path;
  if (typeof value._latitude === 'number') return `${value._latitude}, ${value._longitude}`;

  if (depth > 8) return '…';
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((v) => toPlain(v, depth + 1));
    return value.length > MAX_ITEMS ? [...items, `… ${value.length - MAX_ITEMS} more`] : items;
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toPlain(v, depth + 1)]));
}

/** One page from rows read with one extra, which only says that there are more. */
export function toPage(rows: any[], { limit }: RowQuery, columns?: AdapterColumn[], searchable = true): RowPage {
  const page = rows.slice(0, limit).map((row) => toPlain(row) as Record<string, unknown>);
  const names = new Set(page.flatMap((row) => Object.keys(row)));
  return { rows: page, columns: columns ?? [...names].map((name) => ({ name })), hasMore: rows.length > limit, searchable };
}

/** Sorting and filtering only by columns that exist: their names become part of the statement. */
export function assertColumns(columns: AdapterColumn[], { sort, filter }: RowQuery): void {
  for (const name of [sort?.column, filter?.column]) {
    if (name !== undefined && !columns.some((c) => c.name === name)) throw new ValidationError(`There is no column "${name}".`);
  }
}

/** The text for LIKE with `|` as the escape character, which unlike `\` means the same in every server mode. */
export const likePattern = (text: string) => `%${text.replace(/[|%_]/g, '|$&')}%`;

/** `new URL`, with an error the user can act on: a "#" or "/" in a password is the usual reason. */
export function parseConnectionUri(uri: unknown, protocols: string[]): URL {
  let url: URL | null = null;
  try {
    url = new URL(String(uri ?? '').trim());
  } catch {
    // Reported below
  }
  if (!url?.hostname || !protocols.includes(url.protocol)) {
    throw new ValidationError(
      `The address must look like ${protocols[0]}//user:password@host/database. Special characters in the password, such as # / @, have to be percent-encoded.`
    );
  }
  return url;
}

export type SqlEngine = 'postgresql' | 'mysql';

/** The engine behind a connection that speaks SQL over a URI, or null for the others. AWS RDS runs either; older connections are PostgreSQL. */
export function sqlEngine(provider: string, config: Record<string, unknown>): SqlEngine | null {
  if (provider === 'AWS RDS') return config.engine === 'mysql' ? 'mysql' : 'postgresql';
  if (provider === 'PostgreSQL') return 'postgresql';
  return provider === 'MySQL' || provider === 'MariaDB' ? 'mysql' : null;
}

/** The "AWS RDS" form saves separate fields; every other SQL connection saves a URI. */
export function resolveSqlUri(config: Record<string, unknown>, engine: SqlEngine): string {
  if (typeof config.connectionUri === 'string' && config.connectionUri) return config.connectionUri.trim();

  const { endpoint, port, dbName, username, password } = config as Record<string, string | undefined>;
  if (!endpoint || !username || !password) {
    throw new ValidationError('Enter a connection URI, or an endpoint, user name and password.');
  }
  const [defaultPort, defaultDb] = engine === 'mysql' ? [3306, ''] : [5432, 'postgres'];
  return `${engine}://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${endpoint.trim()}:${port?.trim() || defaultPort}/${encodeURIComponent(dbName?.trim() || defaultDb)}`;
}

export type TlsMode = 'off' | 'prefer' | 'require' | 'verify-ca' | 'verify';

/** Reads the TLS wish of an address, in the spellings the common clients and hosts use. */
export function tlsMode(url: URL): TlsMode {
  const get = (name: string) => url.searchParams.get(name)?.toLowerCase();
  const mode = (get('sslmode') ?? get('ssl-mode') ?? '').replace('_', '-');
  if (mode === 'disable' || mode === 'disabled') return 'off';
  if (mode === 'require' || mode === 'required') return 'require';
  if (mode === 'verify-ca') return 'verify-ca';
  if (mode === 'verify-full' || mode === 'verify-identity' || get('sslaccept') === 'strict') return 'verify';
  const ssl = get('ssl');
  if (ssl === 'false' || ssl === '0') return 'off';
  if (ssl && /rejectunauthorized"?\s*:\s*true/.test(ssl)) return 'verify';
  // Encrypt when the server can, like psql and mysql do
  return ssl ? 'require' : 'prefer';
}

export const tlsOptions = (mode: TlsMode) =>
  mode === 'verify'
    ? { rejectUnauthorized: true }
    : mode === 'verify-ca'
      ? { rejectUnauthorized: true, checkServerIdentity: () => undefined }
      // Hosts such as AWS and DigitalOcean sign with their own authority, which "require" does not ask to check
      : { rejectUnauthorized: false };

/** Rejects when the work takes too long. The caller's `finally` then closes the connection. */
export async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Query read timeout'), { code: 'ER_QUERY_TIMEOUT' })), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
    // The work itself fails later, when its connection closes
    work.catch(() => undefined);
  }
}
