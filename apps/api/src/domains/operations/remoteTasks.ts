import { createWriteStream } from 'fs';
import { mkdtemp, rm, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';

import { AppError, ConflictError, ValidationError } from '@servx/errors';

import { getBackupStorage, uploadBackup } from '../../utils/s3Upload';
import { assertDumpTarget, assertToolWorks, buildDumpCommand, readDump, type DumpCommand } from '../backups/dump';
import { RedisAdapter } from '../databases/adapters/redis.adapter';
import { toDatabaseError } from '../databases/errors';
import { getDecryptedConfig } from '../databases/service';
import { syncRepoDetails } from '../github/controller';
import { KEEP_MINUTES, keepBackup } from './backups';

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
  await pipeline(readDump(dump, dir), limitTo(maxBytes), createWriteStream(filePath, { mode: 0o600 }));
  return filePath;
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
