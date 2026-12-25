import crypto from 'crypto';
import { rm } from 'fs/promises';

/** A finished backup waits this long for its download. */
export const KEEP_MINUTES = 15;

interface Backup {
  userId: string;
  dir: string;
  file: string;
  name: string;
  timer: NodeJS.Timeout;
}

const backups = new Map<string, Backup>();

function drop(key: string): void {
  const backup = backups.get(key);
  if (!backup) return;
  clearTimeout(backup.timer);
  backups.delete(key);
  rm(backup.dir, { recursive: true, force: true }).catch((err) => console.error('[Backups] Could not delete a file:', err.message));
}

/** Keeps a dump for its user to download, in place of the last one. The key is the only way to it. */
export function keepBackup(userId: string, dir: string, file: string, name: string): string {
  for (const [key, backup] of backups) if (backup.userId === userId) drop(key);
  const key = crypto.randomBytes(32).toString('hex');
  const timer = setTimeout(() => drop(key), KEEP_MINUTES * 60_000);
  timer.unref();
  backups.set(key, { userId, dir, file, name, timer });
  return key;
}

export const findBackup = (key: string): { file: string; name: string } | undefined => backups.get(key);
