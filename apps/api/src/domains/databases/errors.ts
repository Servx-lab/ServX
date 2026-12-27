import { AppError, isAppError } from '@servx/errors';

const REASONS: [RegExp, string][] = [
  [/ENOTPUBLIC/, 'This address is inside a private network, which the ServX server cannot reach. Use the public address of the database.'],
  [/ENOTFOUND|EAI_AGAIN|ENODATA|NJS-530/, 'There is no server with this name. Check the host.'],
  [/\b(28P01|28000|1045|ER_ACCESS_DENIED_ERROR|AuthenticationFailed|AtlasError|WRONGPASS|NOAUTH|ORA-01017)\b|bad auth|SASL|invalid password/i, 'The database refused the user name or password.'],
  [/\b(3D000|ER_BAD_DB_ERROR|ER_DBACCESS_DENIED_ERROR|ORA-12514|NJS-518)\b/, 'This database does not exist, or this user may not open it.'],
  [/\b(57014|ER_STATEMENT_TIMEOUT|ER_QUERY_TIMEOUT|ER_QUERY_INTERRUPTED|PROTOCOL_SEQUENCE_TIMEOUT|MaxTimeMSExpired|DEADLINE|NJS-123|DPI-1067)\b|Query read timeout|max_statement_time|maximum statement execution time/, 'The database needed more than 15 seconds. Try a filter, or a smaller table.'],
  [/\b(25006|ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION|ORA-14551|ORA-01456)\b/, 'Opening this would change data, so ServX does not run it.'],
  [/\b(42501|ER_TABLEACCESS_DENIED_ERROR|ER_SPECIFIC_ACCESS_DENIED_ERROR|ER_VIEW_INVALID|Unauthorized|NOPERM|PERMISSION_DENIED|ORA-01031|ORA-00942)\b/, 'This database user is not allowed to read it.'],
  [/\b(ORA-22849|ORA-00932|ORA-00997)\b/, 'Oracle cannot sort or filter by this type of column. Choose another one.'],
  [/SELF_SIGNED|DEPTH_ZERO|UNABLE_TO_|CERT_|ERR_TLS|certificate/i, 'The certificate of the database could not be verified. Use sslmode=require to connect without checking it.'],
  [/does not support (SSL|secure)|HANDSHAKE_NO_SSL_SUPPORT/i, 'This server does not support encrypted connections. Remove the SSL setting to connect without encryption.'],
  [/\b(53300|ER_CON_COUNT_ERROR|ER_TOO_MANY_USER_CONNECTIONS)\b|max number of clients/, 'The database has no free connections right now. Try again in a moment.'],
  [/\b(55P03|ER_LOCK_WAIT_TIMEOUT|LockTimeout)\b/, 'Someone else has locked a table right now. Try again in a moment.'],
  [/ECONNREFUSED/, 'The server refused the connection. Check the port, and that the database accepts connections from the internet.'],
  [/ETIMEDOUT|EHOSTUNREACH|timed? ?out|timeout|ServerSelection/i, 'The server did not answer. Check the host and port, and that its firewall allows connections from the internet.'],
  [/ENETUNREACH/, 'This address only works over IPv6, which the ServX server cannot use. With Supabase, copy the "Session pooler" address instead of the direct one.'],
  [/\b57P0[1-3]\b|ECONNRESET|EPIPE|Socket closed|Connection terminated|PROTOCOL_CONNECTION_LOST|connection .*closed/i, 'The server closed the connection. Check the port, and whether it needs SSL.'],
];

/** Everything a driver error says, including the reasons it wraps. */
function details(err: any, depth = 0): string {
  if (!err || depth > 4) return '';
  const servers = err.reason?.servers instanceof Map ? [...err.reason.servers.values()].map((s: any) => s.error) : [];
  return [err.code, err.codeName, err.name, err.message, ...[err.cause, ...(err.errors ?? []), ...servers].map((e) => details(e, depth + 1))]
    .filter(Boolean)
    .join(' ');
}

/**
 * A database that refuses or fails is the answer to the user's request, not an incident on the ServX server.
 * Mistakes in our own code have no code from a driver and pass through unchanged.
 */
export function toDatabaseError(err: any): unknown {
  if (isAppError(err)) return err;
  if (!err?.code && (err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError)) return err;
  const text = details(err);
  const known = REASONS.find(([pattern]) => pattern.test(text));
  const message = known
    ? known[1]
    : `The database answered: ${String(err?.message ?? 'unknown error').replace(/\s+Help: https:\S+/, '').replace(/\/\/[^/\s@]*@/g, '//').slice(0, 300)}`;
  return new AppError(message, 422, 'DATABASE_ERROR');
}
