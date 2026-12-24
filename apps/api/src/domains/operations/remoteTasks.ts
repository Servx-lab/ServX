import { spawn } from 'child_process';
import { createWriteStream } from 'fs';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { PassThrough } from 'stream';
import { pipeline } from 'stream/promises';
import { createGzip } from 'zlib';

import { AppError, ValidationError } from '@servx/errors';

import { databaseAddress } from '../../utils/publicNetwork';
import { getBackupStorage, uploadBackup } from '../../utils/s3Upload';
import { RedisAdapter } from '../databases/adapters/redis.adapter';
import { createMongoClient } from '../databases/adapters/mongodb.adapter';
import { resolvePostgresUri } from '../databases/adapters/postgres.adapter';
import { toDatabaseError } from '../databases/errors';
import { getDecryptedConfig } from '../databases/service';
import { syncRepoDetails } from '../github/controller';

interface TaskPlan {
  impactLevel: 'low' | 'medium' | 'high';
  description: string;
  /** Does the work and resolves to a message for the user. */
  run: () => Promise<string>;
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

  const isPostgres = provider === 'PostgreSQL' || provider === 'AWS RDS';
  if (!isPostgres && provider !== 'MySQL' && provider !== 'MariaDB') {
    throw new ValidationError(`Backups are not supported for ${provider} connections.`);
  }

  const url = new URL(isPostgres ? resolvePostgresUri(config) : String(config.connectionUri));
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const database = decodeURIComponent(url.pathname.slice(1));

  if (isPostgres) {
    const sslmode = url.searchParams.get('sslmode');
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
        ...(sslmode ? { PGSSLMODE: sslmode } : {}),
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
      // "--" stops a database name such as "--result-file=x" being read as an option
      ...(database ? ['--', database] : ['--all-databases']),
    ],
    env: { MYSQL_PWD: password },
    gzip: true,
    extension: 'sql.gz',
  };
}

async function dumpToFile(dump: DumpCommand, dir: string): Promise<string> {
  const filePath = path.join(dir, 'dump');
  const args = [...dump.args];
  if (dump.configFile) {
    const configPath = path.join(dir, 'config.yaml');
    await writeFile(configPath, dump.configFile, { mode: 0o600 });
    args.unshift(`--config=${configPath}`);
  }

  const child = spawn(dump.command, args, {
    // Only what the tool needs: the API's own secrets stay out of the child process
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...dump.env } as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  const exited = new Promise<void>((resolve, reject) => {
    child.on('error', (err: NodeJS.ErrnoException) => {
      reject(new AppError(
        err.code === 'ENOENT'
          ? `${dump.command} is not installed on the ServX API server, so this database cannot be backed up.`
          : `Could not start ${dump.command}: ${err.message}`,
        503,
        'BACKUP_TOOL_UNAVAILABLE'
      ));
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new AppError(`${dump.command} failed: ${stderr.trim() || `exit code ${code}`}`, 502, 'BACKUP_FAILED'));
    });
  });

  await Promise.all([
    exited,
    pipeline(child.stdout, dump.gzip ? createGzip() : new PassThrough(), createWriteStream(filePath, { mode: 0o600 })),
  ]);
  return filePath;
}

/** The dump tools connect on their own, so the addresses are checked before they start. */
async function assertDumpTarget(provider: string, config: Record<string, unknown>): Promise<void> {
  try {
    const hosts =
      provider === 'MongoDB'
        ? createMongoClient(config.connectionUri).options.hosts.map((h) => h.toString().replace(/:\d+$/, ''))
        : [new URL(provider === 'PostgreSQL' || provider === 'AWS RDS' ? resolvePostgresUri(config) : String(config.connectionUri)).hostname];
    await Promise.all(hosts.map((host) => databaseAddress(host.replace(/^\[|\]$/g, ''))));
  } catch (err) {
    throw toDatabaseError(err);
  }
}

async function planBackup(userId: string, connectionId: string): Promise<TaskPlan> {
  const { provider, config } = await getDecryptedConfig(connectionId, userId);
  const dump = buildDumpCommand(provider, config);
  await assertDumpTarget(provider, config);

  const storage = getBackupStorage();
  if (!storage) {
    throw new AppError(
      'Backup storage is not configured. Set BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID and BACKUP_S3_SECRET_ACCESS_KEY on the API server.',
      503,
      'BACKUP_NOT_CONFIGURED'
    );
  }

  return {
    impactLevel: 'low',
    description: `Exports this ${provider} database with ${dump.command} and uploads it to the "${storage.bucket}" S3 bucket. The database stays online, with extra read load while the export runs.`,
    // shortcut: runs inside the request, so a proxy timeout caps the duration; move to a job queue for large databases
    run: async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'servx-backup-'));
      try {
        const file = await dumpToFile(dump, dir);
        const key = `servx-backups/${userId}/${connectionId}/${new Date().toISOString().replace(/[:.]/g, '-')}.${dump.extension}`;
        try {
          await uploadBackup(storage, key, file);
        } catch (err: any) {
          // The axios error carries the signed URL; keep it out of logs and incident records
          throw new AppError(`Backup upload failed: ${err.response?.status ?? err.code ?? 'network error'}`, 502, 'BACKUP_UPLOAD_FAILED');
        }
        return `Backup saved to s3://${storage.bucket}/${key}`;
      } finally {
        await rm(dir, { recursive: true, force: true });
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
    run: async () => `Deleted ${await redis.flush()} Redis keys`,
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
      return `Synced ${fullName} from GitHub`;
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
