import crypto from 'crypto';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { pipeline } from 'stream/promises';
import { createGunzip } from 'zlib';

import { decrypt } from '@servx/crypto';
import { AppError, isAppError } from '@servx/errors';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { alertUser } from '../alerts/deliver';
import { toDatabaseError } from '../databases/errors';
import { getDecryptedConfig } from '../databases/service';
import { auditEmitter } from '../operations/auditEmitter';
import { BrokenFile, differences, MongoReader, MySqlReader, PostgresReader, type Counted, type Counts, type Reader } from './counts';
import { watchDatabase, type Witness } from './database';
import { assertDumpTarget, assertToolWorks, buildDumpCommand, readDump, tool, type DumpCommand } from './dump';
import { nextRun, type Schedule } from './schedule';
import { FOLDER, giveUp, read, remove, StorageError, upload, type Kind, type Store } from './storage';

/** The largest file, measured on the free server: see docs/features/backups.md. */
export const MAX_BYTES = 2 * 1024 ** 3;
const MINUTE = 60_000;
/** The same length as in claim_backup_plan. */
const LEASE = 3 * MINUTE;
const BEAT = 20_000;
const LONGEST = 3 * 60 * MINUTE;
/** A backup on schedule is started this often before it counts as failed. */
const TRIES = 3;
const AGAIN_AFTER = 10 * MINUTE;

export interface StoreRow {
  id: string;
  user_id: string;
  kind: Kind;
  endpoint: string | null;
  region: string;
  bucket: string;
  hint: string;
  encrypted_keys: string;
  iv: string;
  can_read: boolean;
  can_remove: boolean;
  created_at: string;
}

export interface Plan extends Schedule {
  id: string;
  user_id: string;
  connection_id: string;
  store_id: string;
  keep: number;
  paused: boolean;
  next_at: string;
  manual: boolean;
  attempt: number;
  lease: string | null;
}

export interface Run {
  id: string;
  plan_id: string;
  user_id: string;
  state: 'running' | 'ok' | 'failed' | 'stopped';
  phase: 'copy' | 'test';
  started_at: string;
  ended_at: string | null;
  key: string;
  version: string | null;
  upload_id: string | null;
  bytes: number;
  sha256: string | null;
  tables: number | null;
  rows: number | null;
  test: 'passed' | 'broken' | 'untested' | null;
  note: string | null;
  deleted_at: string | null;
  resolved_at: string | null;
}

const plans = () => supabaseAdmin.from('backup_plans');
const runs = () => supabaseAdmin.from('backup_runs');
const at = (ms = Date.now()) => new Date(ms).toISOString();

export async function must<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export const storeOf = (row: StoreRow): Store => ({
  kind: row.kind, endpoint: row.endpoint, region: row.region, bucket: row.bucket, ...JSON.parse(decrypt({ iv: row.iv, content: row.encrypted_keys })),
});

/** The backup was stopped on purpose, or lost to another server. */
class Stopped extends Error {}

// ─── The test ────────────────────────────────────────────────────────────────

/** Lets pg_restore unpack the file: what it cannot read, nobody could put back. */
async function unpackPostgres(file: AsyncIterable<Buffer>, reader: Reader, signal: AbortSignal): Promise<void> {
  const [command, env] = tool('pg_restore');
  const child = spawn(command, ['--data-only', '--file=-'], { env, stdio: ['pipe', 'pipe', 'pipe'], signal });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-500); });
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  exited.catch(() => undefined);
  // It can be done before the end of the file; the rest is still read, as all of it is checked
  child.stdin.on('error', () => undefined);
  const free = () =>
    new Promise<void>((resolve) => {
      const go = () => {
        child.stdin.off('drain', go).off('close', go);
        resolve();
      };
      child.stdin.on('drain', go).on('close', go);
    });
  let stopped: unknown;
  const fed = (async () => {
    for await (const chunk of file) if (child.stdin.writable && !child.stdin.write(chunk)) await free();
  })().catch((err) => { stopped = err; }).finally(() => child.stdin.end());
  try {
    for await (const chunk of child.stdout) reader.push(chunk);
    const code = await exited;
    await fed;
    // The storage failed, and not the file
    if (stopped) throw stopped;
    if (code !== 0) throw new BrokenFile(`The file cannot be read: ${stderr.trim().split('\n')[0] || 'pg_restore gave up'}`);
  } finally {
    child.kill();
  }
}

/** Reads the file back out of the storage, from the first byte to the last, and counts what is in it. */
async function readBack(store: Store, run: Run, dump: DumpCommand, database: string, signal: AbortSignal): Promise<Counts> {
  const hash = crypto.createHash('sha256');
  const file = async function* () {
    for await (const chunk of read(store, run.key, signal)) {
      hash.update(chunk);
      yield chunk;
    }
  };
  const reader = dump.command === 'pg_dump' ? new PostgresReader() : dump.command === 'mongodump' ? new MongoReader() : new MySqlReader(database);
  if (reader instanceof PostgresReader) {
    await unpackPostgres(file(), reader, signal);
  } else {
    await pipeline(file, createGunzip(), async (unpacked) => {
      for await (const chunk of unpacked) reader.push(chunk as Buffer);
    }).catch((err) => {
      if (/^Z_/.test(err.code ?? '')) throw new BrokenFile('The file is damaged and cannot be unpacked.');
      throw err;
    });
  }
  const found = reader.end();
  if (hash.digest('hex') !== run.sha256) throw new BrokenFile('The storage gave back something else than what was written.');
  return found;
}

type Result = Pick<Run, 'test' | 'note' | 'tables' | 'rows'>;

async function testFile(store: Store, canRead: boolean, run: Run, dump: DumpCommand, database: string, counted: Promise<Counted>, signal: AbortSignal): Promise<Result> {
  const result = (test: Run['test'], note: string | null, found?: Counts): Result => ({
    test, note, tables: found?.size ?? null, rows: found ? [...found.values()].reduce((sum, n) => sum + n, 0) : null,
  });
  counted.catch(() => undefined);
  if (!canRead) return result('untested', 'The key of this storage may not read files.');
  let found: Counts;
  try {
    found = await readBack(store, run, dump, database, signal).catch((err) => {
      if (err instanceof StorageError && err.problem.retry) return readBack(store, run, dump, database, signal);
      throw err;
    });
  } catch (err) {
    signal.throwIfAborted();
    if (err instanceof BrokenFile) return result('broken', err.message);
    if (err instanceof StorageError) return result('untested', err.message);
    console.error('[Backups] A file could not be tested:', (err as Error).message);
    return result('untested', 'ServX could not test this file.');
  }
  try {
    const differ = differences(found, await counted);
    return result(differ.length ? 'broken' : 'passed', differ.join(' ') || null, found);
  } catch (err: any) {
    const reason = toDatabaseError(err);
    return result('untested', `The file can be read, but the database could not be counted: ${isAppError(reason) ? reason.message : 'it did not answer.'}`, found);
  }
}

// ─── One backup ──────────────────────────────────────────────────────────────

/** Keeps the plan for this server while it works, and ends the work when the plan is paused, gone or lost. */
function hold(plan: Plan, control: AbortController, progress: () => Partial<Run>, run: Run) {
  const slow = setTimeout(() => control.abort(new AppError('It was not finished after 3 hours.', 422, 'BACKUP_TOO_SLOW')), LONGEST);
  let beating: Promise<void> | null = null;
  const beat = async () => {
    try {
      const lease = at(Date.now() + LEASE);
      const [kept] = await must<Plan[]>(plans().update({ lease }).eq('id', plan.id).eq('lease', plan.lease!).select('*'));
      if (!kept) return control.abort(new Stopped('It was removed while it ran.'));
      plan.lease = kept.lease;
      if (kept.paused && !plan.paused) return control.abort(new Stopped('You paused it while it ran.'));
      await must(runs().update(progress()).eq('id', run.id));
    } catch (err: any) {
      console.warn('[Backups] The state of a backup could not be stored:', err.message);
      if (Date.parse(plan.lease!) < Date.now()) control.abort(new Stopped('ServX lost its own database while it ran.'));
    }
  };
  const timer = setInterval(() => { beating ??= beat().finally(() => { beating = null; }); }, BEAT);
  return async () => {
    clearTimeout(slow);
    clearInterval(timer);
    await beating;
  };
}

/** Closes the plan for this time. False when another server has it, or it is gone. */
async function finish(plan: Plan, set: Partial<Plan>): Promise<boolean> {
  const closed = await must<{ id: string }[]>(plans().update({ lease: null, ...set }).eq('id', plan.id).eq('lease', plan.lease!).select('id'));
  return closed.length > 0;
}

/** Done until the next time, by the schedule as it is now: the user can have changed it meanwhile. */
async function over(plan: Plan): Promise<Partial<Plan>> {
  const [now = plan] = await must<Plan[]>(plans().select('*').eq('id', plan.id));
  plan.keep = now.keep;
  return { attempt: 0, manual: false, next_at: nextRun(now).toISOString() };
}

/** Deletes what is older than the newest `keep` good ones, but never the last one that was tested. Only files this plan wrote itself. */
async function tidy(plan: Plan, row: StoreRow): Promise<void> {
  if (!row.can_remove) return;
  const files = await must<Run[]>(runs().select('id, key, version, test').eq('plan_id', plan.id).eq('state', 'ok').is('deleted_at', null).order('started_at', { ascending: false }));
  const tested = files.find((file) => file.test === 'passed');
  let good = 0;
  const old = files.filter((file) => {
    if (good >= plan.keep) return file !== tested;
    if (file.test !== 'broken') good++;
    return false;
  });
  for (const file of old) {
    await remove(storeOf(row), file.key, file.version);
    await must(runs().update({ deleted_at: at() }).eq('id', file.id));
  }
}

/** Cleans up after a server that stopped in the middle. Returns a run whose file was written already. */
async function pickUp(plan: Plan, store: Store): Promise<Run | null> {
  const left = await must<Run[]>(runs().select('*').eq('plan_id', plan.id).eq('state', 'running').order('started_at', { ascending: false }));
  let written: Run | null = null;
  for (const run of left) {
    if (run.phase === 'test' && !written) {
      written = run;
      continue;
    }
    if (run.upload_id) await giveUp(store, run.key, run.upload_id);
    await must(runs().update({ state: 'stopped', ended_at: at(), note: 'The ServX server restarted while it ran.' }).eq('id', run.id));
  }
  return written;
}

const slug = (name: string) => name.normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).toLowerCase() || 'database';

async function succeed(plan: Plan, row: StoreRow, run: Run, name: string, result: Result): Promise<void> {
  if (!(await finish(plan, await over(plan)))) return;
  await must(runs().update({ state: 'ok', ended_at: at(), ...result }).eq('id', run.id));
  console.log(`[Backups] ${plan.id}: ${Math.round(run.bytes / 1024)} KB, ${result.test}`);
  if (result.test === 'broken') {
    auditEmitter.log(plan.user_id, 'incident', `🚨 ${name}: the backup does not hold what the database has`);
  } else {
    await must(runs().update({ resolved_at: at() }).eq('plan_id', plan.id).neq('id', run.id).is('resolved_at', null).or('state.eq.failed,test.eq.broken'));
    auditEmitter.log(plan.user_id, 'task', `${name} was backed up${result.test === 'passed' ? ' and the file was tested' : ''}`);
    await tidy(plan, row).catch((err) => console.warn(`[Backups] ${plan.id}: old files could not be deleted:`, err.message));
  }
  await alertUser(plan.user_id);
}

/** Notes why it did not work. One on schedule is tried again before anyone is told. */
async function fail(plan: Plan, run: Run | null, name: string, err: any): Promise<void> {
  const stopped = err instanceof Stopped;
  const known = stopped || isAppError(err);
  const code = stopped ? 'stopped' : err.code;
  if (!known) console.error(`[Backups] ${plan.id} failed:`, err.stack);
  else console.warn(`[Backups] ${plan.id} failed:`, code);
  const again = !stopped && !plan.manual && plan.attempt < TRIES && !['BACKUP_TOO_LARGE', 'BACKUP_TOO_SLOW'].includes(code);
  const reason = known ? String(err.message).slice(0, 600) : 'This is a fault of ServX. It is tried again at the next time.';
  const mine = await finish(plan, again ? { next_at: at(Date.now() + plan.attempt * AGAIN_AFTER) } : await over(plan));
  const state = !mine || again || stopped ? 'stopped' : 'failed';
  const set = { state, ended_at: at(), note: reason };
  if (run) await must(runs().update(set).eq('id', run.id));
  else if (mine) await must(runs().insert({ plan_id: plan.id, user_id: plan.user_id, key: '', ...set }));
  if (state !== 'failed') return;
  auditEmitter.log(plan.user_id, 'incident', `🚨 ${name} could not be backed up`);
  await alertUser(plan.user_id);
}

/** Makes one backup: database → storage → read back → compared with the database. */
export async function runPlan(plan: Plan): Promise<void> {
  let run: Run | null = null;
  let name = 'A database';
  let witness: Witness | undefined;
  let release: (() => Promise<void>) | undefined;
  let row: StoreRow | undefined;
  let dir: string | undefined;
  const control = new AbortController();
  const { signal } = control;
  try {
    row = await must<StoreRow>(supabaseAdmin.from('backup_stores').select('*').eq('id', plan.store_id).eq('user_id', plan.user_id).single());
    const store = storeOf(row);
    const connection = await getDecryptedConfig(plan.connection_id, plan.user_id);
    name = connection.name;
    const written = await pickUp(plan, store);
    if (written) {
      run = written;
      return await succeed(plan, row, run, name, { test: 'untested', note: 'The ServX server restarted before the file was tested.', tables: null, rows: null });
    }
    if (plan.attempt > TRIES) throw new AppError(`The ServX server restarted ${TRIES} times while this backup ran.`, 422, 'BACKUP_TOO_SLOW');

    const dump = buildDumpCommand(connection.provider, connection.config);
    const key = `${FOLDER}/${slug(name)}-${plan.id.slice(0, 8)}/${slug(name)}-${at().slice(0, 19).replace(/:/g, '-')}.${dump.extension}`;
    run = await must<Run>(runs().insert({ plan_id: plan.id, user_id: plan.user_id, key }).select('*').single());
    let bytes = 0;
    release = hold(plan, control, () => (bytes ? { bytes } : {}), run);

    await assertDumpTarget(connection.provider, connection.config);
    await assertToolWorks(dump.command);
    witness = await watchDatabase(connection.provider, connection.config).catch((err) => { throw toDatabaseError(err); });
    if (witness.snapshot) dump.args.push(`--snapshot=${witness.snapshot}`);
    dir = await mkdtemp(path.join(os.tmpdir(), 'servx-backup-'));

    const file = await upload(store, key, readDump(dump, dir, signal), {
      maxBytes: MAX_BYTES,
      signal,
      onStart: (upload_id) => must(runs().update({ upload_id }).eq('id', run!.id)),
      onProgress: (n) => { bytes = n; },
    });
    Object.assign(run, file, { phase: 'test', upload_id: null });
    await must(runs().update({ ...file, phase: 'test', upload_id: null }).eq('id', run.id));

    const counted = witness.count().finally(witness.close);
    const database = connection.provider === 'MongoDB' ? '' : dump.args.at(-1)!;
    const result = await testFile(store, row.can_read, run, dump, database, counted, signal);
    await release();
    await succeed(plan, row, run, name, result);
  } catch (err) {
    await release?.();
    const reason = signal.aborted ? signal.reason : err;
    // The file is written; only its test was stopped
    if (row && run?.sha256 && signal.aborted) await succeed(plan, row, run, name, { test: 'untested', note: reason.message, tables: null, rows: null });
    else await fail(plan, run, name, reason);
  } finally {
    witness?.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
