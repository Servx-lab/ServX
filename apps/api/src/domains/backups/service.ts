import { encrypt } from '@servx/crypto';
import { NotFoundError, ValidationError } from '@servx/errors';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { getDecryptedConfig } from '../databases/service';
import { assertDumpTarget, buildDumpCommand } from './dump';
import { must, MAX_BYTES, storeOf, type Plan, type Run, type StoreRow } from './run';
import { nextRun, readSchedule } from './schedule';
import { KINDS, linkTo, readPlace, StorageError, tryOut, type Keys, type Place } from './storage';
import { runDue } from './watch';

const MAX_STORES = 10;
const MAX_PLANS = 20;
const SHOWN_RUNS = 14;
/** What pg_dump, mysqldump and mongodump can read. The other connections use an API key, which cannot export a database. */
const PROVIDERS = ['PostgreSQL', 'MySQL', 'MariaDB', 'AWS RDS', 'MongoDB'];

const stores = () => supabaseAdmin.from('backup_stores');
const plans = () => supabaseAdmin.from('backup_plans');
const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

const shownStore = (row: StoreRow) => ({
  id: row.id,
  kind: row.kind,
  name: row.kind === 'other' ? new URL(row.endpoint!).host : KINDS[row.kind],
  endpoint: row.endpoint,
  region: row.region,
  bucket: row.bucket,
  hint: row.hint,
  canRead: row.can_read,
  canRemove: row.can_remove,
});

const shownRun = (run: Run) => ({
  id: run.id,
  state: run.state,
  phase: run.phase,
  startedAt: run.started_at,
  endedAt: run.ended_at,
  bytes: run.bytes,
  tables: run.tables,
  rows: run.rows,
  test: run.test,
  note: run.note,
  key: run.key,
  deleted: Boolean(run.deleted_at),
});

const isRunning = (plan: Plan) => plan.lease !== null && Date.parse(plan.lease) > Date.now();

const shownPlan = (plan: Plan, runs: Run[] = []) => ({
  id: plan.id,
  connectionId: plan.connection_id,
  storeId: plan.store_id,
  every: plan.every,
  weekday: plan.weekday,
  hour: plan.hour,
  timeZone: plan.time_zone,
  keep: plan.keep,
  paused: plan.paused,
  nextAt: plan.next_at,
  /** Asked for, but another backup of this server is made first. */
  waiting: !isRunning(plan) && (plan.manual || (!plan.paused && Date.parse(plan.next_at) <= Date.now())),
  running: isRunning(plan),
  runs: runs.map(shownRun),
});

async function own<T>(table: 'backup_stores' | 'backup_plans' | 'backup_runs', uid: string, id: unknown, gone: string): Promise<T> {
  const row = isId(id) ? await must<T | null>(supabaseAdmin.from(table).select('*').eq('id', id).eq('user_id', uid).maybeSingle()) : null;
  if (!row) throw new NotFoundError(gone);
  return row;
}
const ownStore = (uid: string, id: unknown) => own<StoreRow>('backup_stores', uid, id, 'This storage is no longer connected.');
const ownPlan = (uid: string, id: unknown) => own<Plan>('backup_plans', uid, id, 'This backup no longer exists.');

/** Lets the watcher look now instead of at its next round. The page asks again by itself. */
const lookNow = () => void runDue().catch((err) => console.error('[Backups] The round could not start:', err.message));

export async function getBackups(uid: string) {
  const [storeRows, planRows, runRows, databases] = await Promise.all([
    must<StoreRow[]>(stores().select('*').eq('user_id', uid).order('created_at')),
    must<Plan[]>(plans().select('*').eq('user_id', uid).order('created_at')),
    must<Run[]>(supabaseAdmin.rpc('recent_backup_runs', { p_user: uid, p_limit: SHOWN_RUNS })),
    must<{ id: string; name: string; provider: string }[]>(supabaseAdmin.from('db_vault').select('id, name, provider').eq('user_id', uid).in('provider', PROVIDERS).order('name')),
  ]);
  return {
    stores: storeRows.map(shownStore),
    plans: planRows.map((plan) => shownPlan(plan, runRows.filter((run) => run.plan_id === plan.id))),
    databases,
    limits: { plans: MAX_PLANS, gigabytes: MAX_BYTES / 1024 ** 3 },
  };
}

function readKeys(body: Record<string, unknown>): Keys {
  const accessKeyId = String(body.accessKeyId ?? '').trim();
  const secretAccessKey = String(body.secretAccessKey ?? '').trim();
  if (!/^[\x21-\x7e]{3,256}$/.test(accessKeyId) || !/^[\x21-\x7e]{3,256}$/.test(secretAccessKey)) throw new ValidationError('Enter the access key and its secret key.');
  return { accessKeyId, secretAccessKey };
}

/** Tries the key at the storage before it is stored: a wrong one should not be found out about at night. */
async function connect(place: Place, keys: Keys) {
  const rights = await tryOut({ ...place, ...keys }).catch((err) => {
    throw err instanceof StorageError ? new ValidationError(err.message) : err;
  });
  const { iv, content } = encrypt(JSON.stringify(keys));
  return { encrypted_keys: content, iv, hint: keys.accessKeyId.slice(-4), can_read: rights.read, can_remove: rights.remove };
}

export async function addStore(uid: string, body: Record<string, unknown>) {
  const place = readPlace(body);
  const keys = readKeys(body);
  const existing = await must<StoreRow[]>(stores().select('*').eq('user_id', uid));
  if (existing.length >= MAX_STORES) throw new ValidationError(`You can connect up to ${MAX_STORES} storages.`);
  if (existing.some((row) => row.bucket === place.bucket && row.endpoint === place.endpoint && row.region === place.region)) {
    throw new ValidationError('This bucket is connected already. You can change its key.');
  }
  const connected = await connect(place, keys);
  return shownStore(await must<StoreRow>(stores().insert({ user_id: uid, ...place, ...connected }).select('*').single()));
}

/** A new key for the same bucket. */
export async function changeKeys(uid: string, id: string, body: Record<string, unknown>) {
  const { kind, endpoint, region, bucket } = await ownStore(uid, id);
  const connected = await connect({ kind, endpoint, region, bucket }, readKeys(body));
  return shownStore(await must<StoreRow>(stores().update(connected).eq('id', id).eq('user_id', uid).select('*').single()));
}

/** The files stay where they are. */
export async function removeStore(uid: string, id: string): Promise<void> {
  await ownStore(uid, id);
  await must(stores().delete().eq('id', id).eq('user_id', uid));
}

function readKeep(input: unknown): number {
  if (!Number.isInteger(input) || (input as number) < 1 || (input as number) > 365) throw new ValidationError('Choose how many backups to keep, from 1 to 365.');
  return input as number;
}

export async function addPlan(uid: string, body: Record<string, unknown>) {
  const schedule = readSchedule(body);
  const keep = readKeep(body.keep);
  if (!isId(body.connectionId)) throw new ValidationError('Choose a database.');
  const [store, { provider, config }, existing] = await Promise.all([
    ownStore(uid, body.storeId),
    getDecryptedConfig(body.connectionId, uid),
    must<{ id: string }[]>(plans().select('id').eq('user_id', uid)),
  ]);
  if (existing.length >= MAX_PLANS) throw new ValidationError(`You can plan up to ${MAX_PLANS} backups.`);
  buildDumpCommand(provider, config);
  await assertDumpTarget(provider, config);
  const { data, error } = await plans()
    .insert({ user_id: uid, connection_id: body.connectionId, store_id: store.id, ...schedule, keep, next_at: nextRun(schedule).toISOString() })
    .select('*')
    .single();
  if (error?.code === '23505') throw new ValidationError('This database is backed up into this storage already.');
  if (error) throw error;
  return shownPlan(data);
}

export async function changePlan(uid: string, id: string, body: Record<string, unknown>): Promise<void> {
  const plan = await ownPlan(uid, id);
  const set: Partial<Plan> = {};
  if (body.keep !== undefined) set.keep = readKeep(body.keep);
  if (typeof body.paused === 'boolean') set.paused = body.paused;
  if (body.every !== undefined) Object.assign(set, readSchedule(body));
  if (!Object.keys(set).length) throw new ValidationError('There is nothing to change.');
  // While one runs, the next time is worked out at its end
  if (!isRunning(plan) && !plan.manual && (body.every !== undefined || set.paused === false)) {
    Object.assign(set, { next_at: nextRun({ ...plan, ...set }).toISOString(), attempt: 0 });
  }
  await must(plans().update(set).eq('id', id).eq('user_id', uid));
}

export async function backUpNow(uid: string, id: string): Promise<void> {
  const plan = await ownPlan(uid, id);
  if (isRunning(plan)) throw new ValidationError('This backup is being made right now.');
  await must(plans().update({ next_at: new Date().toISOString(), manual: true, attempt: 0 }).eq('id', id).eq('user_id', uid));
  lookNow();
}

/** The files stay where they are. */
export async function removePlan(uid: string, id: string): Promise<void> {
  await ownPlan(uid, id);
  await must(plans().delete().eq('id', id).eq('user_id', uid));
}

/** The browser takes the file from the storage itself, with an address that works for five minutes. */
export async function linkToRun(uid: string, id: string): Promise<{ url: string }> {
  const run = await own<Run>('backup_runs', uid, id, 'This backup no longer exists.');
  if (run.state !== 'ok' || run.deleted_at) throw new NotFoundError('The file of this backup was deleted.');
  const plan = await ownPlan(uid, run.plan_id);
  const store = await ownStore(uid, plan.store_id);
  if (!store.can_read) throw new ValidationError('The key of this storage may not read files. Download the file on the page of your storage.');
  return { url: linkTo(storeOf(store), run.key) };
}
