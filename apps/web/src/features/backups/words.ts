import type { Plan, Run, Schedule } from './api';

export type Tone = 'approved' | 'hold' | 'redline' | 'neutral';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const timeOf = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

/** Names the time zone only when it is not the one of this computer. */
export function scheduleText({ every, weekday, hour, timeZone }: Schedule, here: string): string {
  return `${every === 'day' ? 'Every day' : `Every ${DAYS[weekday]}`} at ${timeOf(hour)}${timeZone === here ? '' : ` (${timeZone})`}`;
}

export function sizeText(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function runState(run: Run): { tone: Tone; text: string } {
  if (run.state === 'running') return { tone: 'hold', text: run.phase === 'test' ? 'Testing' : 'Copying' };
  if (run.state === 'failed') return { tone: 'redline', text: 'Failed' };
  if (run.state === 'stopped') return { tone: 'neutral', text: 'Stopped' };
  if (run.test === 'passed') return { tone: 'approved', text: 'Tested' };
  return run.test === 'broken' ? { tone: 'redline', text: 'Not right' } : { tone: 'hold', text: 'Not tested' };
}

/** The state of a plan: what is going on, or else how the newest backup ended. */
export function planState(plan: Plan): { tone: Tone; text: string } {
  const [newest] = plan.runs;
  if (plan.running) return newest?.state === 'running' ? runState(newest) : { tone: 'hold', text: 'Starting' };
  if (plan.waiting) return { tone: 'hold', text: 'Waiting' };
  if (plan.paused) return { tone: 'neutral', text: 'Paused' };
  return newest ? runState(newest) : { tone: 'neutral', text: 'None yet' };
}

/** The newest file that can be put back. */
export const lastGood = (plan: Plan): Run | undefined => plan.runs.find((run) => run.state === 'ok' && run.test !== 'broken' && !run.deleted);

/** How a file is put back into an empty database, with the program of that database. */
export function restoreCommand(provider: string, file: string): string {
  if (file.endsWith('.dump')) return `pg_restore --no-owner --no-acl -d "postgresql://USER:PASSWORD@HOST/EMPTY_DB" ${file}`;
  if (provider === 'MongoDB') return `mongorestore --uri "mongodb://HOST" --gzip --archive=${file}`;
  return `gunzip -c ${file} | mysql -h HOST -u USER -p EMPTY_DB`;
}
