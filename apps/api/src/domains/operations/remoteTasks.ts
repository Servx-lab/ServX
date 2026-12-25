import { execFile, spawn } from 'child_process';
import { createWriteStream, existsSync } from 'fs';
import { mkdtemp, rm, stat, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { PassThrough, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import { createGzip } from 'zlib';

import { AppError, ConflictError, ValidationError } from '@servx/errors';

import { databaseAddress } from '../../utils/publicNetwork';
import { getBackupStorage, uploadBackup } from '../../utils/s3Upload';
import { RedisAdapter } from '../databases/adapters/redis.adapter';
import { createMongoClient } from '../databases/adapters/mongodb.adapter';
import { resolveSqlUri, sqlEngine, tlsMode } from '../databases/adapters/shared';
import { toDatabaseError } from '../databases/errors';
import { getDecryptedConfig } from '../databases/service';
import { syncRepoDetails } from '../github/controller';
import { KEEP_MINUTES, keepBackup } from './backups';

/** What install-backup-tools.mjs installed on this server; elsewhere the programs of the system are used. */
const TOOLS = path.resolve(__dirname, '../../../.tools');
const MINUTE = 60_000;
const GB = 1024 ** 3;

interface TaskResult {
  message: string;
  /** Path under the API address, for a file the user takes home. */
  download?: string;
}

interface TaskPlan {
  impactLevel: 'low' | 'medium' | 'high';
  description: string;
  /** Does the work. The message is for the user. */
  run: () => Promise<TaskResult>;
}

interface DumpCommand {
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
      args: ['--format=custom'],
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
function tool(command: string, env: Record<string, string> = {}): [string, NodeJS.ProcessEnv] {
  const own = path.join(TOOLS, 'bin', command);
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, ...env };
  return existsSync(own)
    ? [own, { ...base, LD_LIBRARY_PATH: path.join(TOOLS, 'lib') } as unknown as NodeJS.ProcessEnv]
    : [command, base as unknown as NodeJS.ProcessEnv];
}

/** Said before the user confirms, not after. */
async function assertToolWorks(command: string): Promise<void> {
  const [file, env] = tool(command);
  await promisify(execFile)(file, ['--version'], { env, timeout: 10_000 }).catch((err) => {
    console.error(`[Backups] ${command} does not start:`, err.message);
    throw new AppError(`The ServX server lacks ${command}, so it cannot back up this database.`, 503, 'BACKUP_TOOL_UNAVAILABLE');
  });
}

const limitTo = (bytes: number) => {
  let size = 0;
  return new Transform({
    transform(chunk, _encoding, done) {
      size += chunk.length;
      if (size <= bytes) return done(null, chunk);
      done(new AppError(`This backup is larger than ${bytes / GB} GB, the most ServX can hold.`, 422, 'BACKUP_TOO_LARGE'));
    },
  });
};

async function dumpToFile(dump: DumpCommand, dir: string, maxBytes: number): Promise<string> {
  const filePath = path.join(dir, 'dump');
  const args = [...dump.args];
  if (dump.configFile) {
    const configPath = path.join(dir, 'config.yaml');
    await writeFile(configPath, dump.configFile, { mode: 0o600 });
    args.unshift(`--config=${configPath}`);
  }

  const [file, env] = tool(dump.command, dump.env);
  const child = spawn(file, args, { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30 * MINUTE });

  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  const exited = new Promise<void>((resolve, reject) => {
    child.on('error', (err) => reject(new AppError(`Could not start ${dump.command}: ${err.message}`, 503, 'BACKUP_TOOL_UNAVAILABLE')));
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new AppError(`${dump.command} failed: ${stderr.trim() || signal || `exit code ${code}`}`, 422, 'BACKUP_FAILED'));
    });
  });

  try {
    await Promise.all([
      exited,
      pipeline(child.stdout, dump.gzip ? createGzip() : new PassThrough(), limitTo(maxBytes), createWriteStream(filePath, { mode: 0o600 })),
    ]);
  } finally {
    child.kill();
  }
  return filePath;
}

/** The dump tools connect on their own, so the addresses are checked before they start. */
async function assertDumpTarget(provider: string, config: Record<string, unknown>): Promise<void> {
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

const size = (bytes: number) => (bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`);

const running = new Set<string>();

async function planBackup(userId: string, connectionId: string): Promise<TaskPlan> {
  const { name, provider, config } = await getDecryptedConfig(connectionId, userId);
  const dump = buildDumpCommand(provider, config);
  await assertDumpTarget(provider, config);
  await assertToolWorks(dump.command);
  const storage = getBackupStorage();

  return {
    impactLevel: 'low',
    description: `Exports this ${provider} database with ${dump.command} and ${
      storage ? `uploads the file to the "${storage.bucket}" bucket` : `gives you the file as a download, up to 1 GB. ServX deletes its copy after ${KEEP_MINUTES} minutes`
    }. The database stays online, with extra read load while the export runs.`,
    // shortcut: runs inside the request, so the page has to stay open; move to a job queue for large databases
    run: async () => {
      if (running.has(userId)) throw new ConflictError('A backup of yours is still running. Wait until it is finished.');
      running.add(userId);
      const dir = await mkdtemp(path.join(os.tmpdir(), 'servx-backup-'));
      let kept = false;
      try {
        // One upload to S3 takes 5 GB at most
        const file = await dumpToFile(dump, dir, storage ? 5 * GB : GB);
        const { size: bytes } = await stat(file);
        const time = new Date().toISOString().replace(/[:.]/g, '-');
        if (!storage) {
          const fileName = `${name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'database'}-${time.slice(0, 16)}.${dump.extension}`;
          const key = keepBackup(userId, dir, file, fileName);
          kept = true;
          return { message: `Backup of ${name} is ready (${size(bytes)}).`, download: `/operations/backups?key=${key}` };
        }

        const key = `servx-backups/${userId}/${connectionId}/${time}.${dump.extension}`;
        try {
          await uploadBackup(storage, key, file);
        } catch (err: any) {
          // The axios error carries the signed URL; keep it out of logs and incident records
          throw new AppError(`Backup upload failed: ${err.response?.status ?? err.code ?? 'network error'}`, 502, 'BACKUP_UPLOAD_FAILED');
        }
        return { message: `Backup saved to s3://${storage.bucket}/${key} (${size(bytes)})` };
      } finally {
        running.delete(userId);
        if (!kept) await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

async function planRedisFlush(userId: string, connectionId: string): Promise<TaskPlan> {
  const { provider, config } = await getDecryptedConfig(connectionId, userId);
  if (provider !== 'Redis') throw new ValidationError('Select a Redis connection.');

  const redis = new RedisAdapter(config);
  let keys: number;
  try {
    keys = await redis.countKeys();
  } catch (err) {
    throw toDatabaseError(err);
  }

  return {
    impactLevel: 'high',
    description: `Permanently deletes all ${keys} keys in this Redis database, including any that are not cache entries. This cannot be undone.`,
    run: async () => ({ message: `Deleted ${await redis.flush()} Redis keys` }),
  };
}

function planGithubSync(userId: string, fullName: string): TaskPlan {
  const [owner, repo, extra] = fullName.split('/');
  if (!owner || !repo || extra !== undefined) throw new ValidationError('Select a GitHub repository.');

  return {
    impactLevel: 'low',
    description: `Fetches the latest commits, contributors, languages and deployments for ${fullName} from GitHub. Nothing in the repository changes.`,
    run: async () => {
      await syncRepoDetails(userId, owner, repo);
      return { message: `Synced ${fullName} from GitHub` };
    },
  };
}

/** Validates a task and describes its real impact. Nothing changes until `run()` is called. */
export async function planTask(userId: string, task: string, targetId: string): Promise<TaskPlan> {
  switch (task) {
    case 'backup-db':
      return planBackup(userId, targetId);
    case 'clear-redis':
      return planRedisFlush(userId, targetId);
    case 'sync-github':
      return planGithubSync(userId, targetId);
    default:
      throw new ValidationError(`Unknown task: ${task}`);
  }
}
