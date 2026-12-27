import { execFile, spawn } from 'child_process';
import { existsSync } from 'fs';
import { writeFile } from 'fs/promises';
import path from 'path';
import { pipeline, type Readable } from 'stream';
import { promisify } from 'util';
import { createGzip } from 'zlib';

import { AppError, ValidationError } from '@servx/errors';

import { databaseAddress } from '../../utils/publicNetwork';
import { createMongoClient } from '../databases/adapters/mongodb.adapter';
import { resolveSqlUri, sqlEngine, tlsMode } from '../databases/adapters/shared';
import { toDatabaseError } from '../databases/errors';

/** What install-backup-tools.mjs installed on this server; elsewhere the programs of the system are used. */
const TOOLS = path.resolve(__dirname, '../../../.tools');
const HOUR = 60 * 60_000;

export interface DumpCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
  /** Contents of a file passed as --config. */
  configFile?: string;
  gzip?: boolean;
  extension: string;
}

/**
 * Builds the native dump command for a connection.
 * Credentials go through env or a private file, never argv, where any local process could read them.
 */
export function buildDumpCommand(provider: string, config: Record<string, unknown>): DumpCommand {
  if (provider === 'MongoDB') {
    return {
      command: 'mongodump',
      args: ['--archive', '--gzip'],
      configFile: `uri: ${JSON.stringify(config.connectionUri)}\n`,
      extension: 'archive.gz',
    };
  }

  const engine = sqlEngine(provider, config);
  if (!engine) throw new ValidationError(`Backups are not supported for ${provider} connections.`);

  const url = new URL(resolveSqlUri(config, engine));
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const database = decodeURIComponent(url.pathname.slice(1));

  const tls = tlsMode(url);
  const verify = tls === 'verify' || tls === 'verify-ca';

  if (engine === 'postgresql') {
    return {
      command: 'pg_dump',
      args: ['--format=custom', '--compress=1'],
      env: {
        PGHOST: host,
        PGPORT: url.port || '5432',
        PGUSER: user,
        PGPASSWORD: password,
        PGDATABASE: database || user,
        PGCONNECT_TIMEOUT: '10',
        // Checking the server's certificate means checking the name too: libpq has no other way with the system's authorities
        ...(verify ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' } : { PGSSLMODE: { off: 'disable', prefer: 'prefer', require: 'require' }[tls] }),
        ...(url.searchParams.get('options') ? { PGOPTIONS: url.searchParams.get('options')! } : {}),
      },
      extension: 'dump',
    };
  }

  return {
    command: 'mysqldump',
    args: [
      `--host=${host}`,
      `--port=${url.port || '3306'}`,
      `--user=${user}`,
      '--single-transaction',
      '--routines',
      '--triggers',
      '--no-tablespaces',
      // MySQL 8 clients query a table that MariaDB and MySQL 5.7 servers lack
      '--loose-column-statistics=0',
      // Would make the file refuse to load on another server
      '--loose-set-gtid-purged=OFF',
      // MySQL 8 asks for it when the connection is not encrypted
      '--loose-get-server-public-key',
      `--loose-ssl-mode=${{ off: 'DISABLED', prefer: 'PREFERRED', require: 'REQUIRED', 'verify-ca': 'VERIFY_CA', verify: 'VERIFY_IDENTITY' }[tls]}`,
      ...(verify ? ['--ssl-ca=/etc/ssl/certs/ca-certificates.crt'] : []),
      // "--" stops a database name such as "--result-file=x" being read as an option
      ...(database ? ['--', database] : ['--all-databases']),
    ],
    env: { MYSQL_PWD: password },
    gzip: true,
    extension: 'sql.gz',
  };
}

/** The program to start, and an environment with only what it needs: the API's own secrets stay out of it. */
export function tool(command: string, env: Record<string, string> = {}): [string, NodeJS.ProcessEnv] {
  const own = path.join(TOOLS, 'bin', command);
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, ...env };
  return existsSync(own)
    ? [own, { ...base, LD_LIBRARY_PATH: path.join(TOOLS, 'lib') } as unknown as NodeJS.ProcessEnv]
    : [command, base as unknown as NodeJS.ProcessEnv];
}

/** Said before the user confirms, not after. */
export async function assertToolWorks(command: string): Promise<void> {
  const [file, env] = tool(command);
  await promisify(execFile)(file, ['--version'], { env, timeout: 10_000 }).catch((err) => {
    console.error(`[Backups] ${command} does not start:`, err.message);
    throw new AppError(`The ServX server lacks ${command}, so it cannot back up this database.`, 503, 'BACKUP_TOOL_UNAVAILABLE');
  });
}

/** The dump tools connect on their own, so the addresses are checked before they start. */
export async function assertDumpTarget(provider: string, config: Record<string, unknown>): Promise<void> {
  try {
    const hosts =
      provider === 'MongoDB'
        ? createMongoClient(config.connectionUri).options.hosts.map((h) => h.toString().replace(/:\d+$/, ''))
        : [new URL(resolveSqlUri(config, sqlEngine(provider, config) ?? 'postgresql')).hostname];
    await Promise.all(hosts.map((host) => databaseAddress(host.replace(/^\[|\]$/g, ''))));
  } catch (err) {
    throw toDatabaseError(err);
  }
}

/**
 * The dump, piece by piece as the program writes it. Nothing of it is kept here: a slow reader slows the program down.
 * Fails after the last piece when the program did, so that half a dump is never taken for a whole one.
 */
export async function* readDump(dump: DumpCommand, dir: string, signal?: AbortSignal): AsyncGenerator<Buffer> {
  const args = [...dump.args];
  if (dump.configFile) {
    const configPath = path.join(dir, 'config.yaml');
    await writeFile(configPath, dump.configFile, { mode: 0o600 });
    args.unshift(`--config=${configPath}`);
  }

  const [file, env] = tool(dump.command, dump.env);
  const child = spawn(file, args, { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 3 * HOUR, signal });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  const exited = new Promise<void>((resolve, reject) => {
    child.on('error', (err) => reject(new AppError(`Could not start ${dump.command}: ${err.message}`, 503, 'BACKUP_TOOL_UNAVAILABLE')));
    child.on('close', (code, killed) => {
      if (code === 0) resolve();
      else reject(new AppError(`${dump.command} failed: ${stderr.trim() || killed || `exit code ${code}`}`, 422, 'BACKUP_FAILED'));
    });
  });
  // It is awaited below, but can fail before that
  exited.catch(() => undefined);

  // The lightest level: half the work of the usual one, for a file that is a tenth larger
  const out: Readable = dump.gzip ? pipeline(child.stdout, createGzip({ level: 1 }), () => undefined) : child.stdout;
  try {
    yield* out as AsyncIterable<Buffer>;
    await exited;
  } finally {
    child.kill();
  }
}
