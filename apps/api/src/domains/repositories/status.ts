/**
 * What the apps of the users ask every few seconds, from every open tab. Answers come from memory for a few
 * seconds, so a busy site costs one database read per interval instead of one per visitor.
 */
import { supabaseAdmin } from '../../utils/supabaseAdmin';

const FRESH_MS = 5_000;
/** A slow database must not outlast the patience of the apps. */
const WAIT_MS = 1_500;
const MAX_PINS = 10_000;
const MAX_ORIGINS = 10;

/** null: there is no such PIN. */
type Status = boolean | null;

const known = new Map<string, { status: Status; until: number }>();
const reading = new Map<string, Promise<Status>>();

export function rememberStatus(pin: string, status: Status): void {
  if (known.size >= MAX_PINS) known.clear();
  known.set(pin, { status, until: Date.now() + FRESH_MS });
}

async function readStatus(pin: string): Promise<Status> {
  const { data, error } = await supabaseAdmin.from('servx_repositories').select('is_maintenance').eq('servx_pin', pin).maybeSingle();
  if (error) throw error;
  const status = data ? data.is_maintenance : null;
  rememberStatus(pin, status);
  return status;
}

/**
 * While the database is away the last answer stays valid. Without one this throws and the app keeps the state it
 * has: "off" would open an app that was closed on purpose.
 */
export async function checkMaintenance(pin: string): Promise<Status> {
  if (!/^svx_[0-9a-f]{24}$/.test(pin)) return null;
  const last = known.get(pin);
  if (last && last.until > Date.now()) return last.status;

  let read = reading.get(pin);
  if (!read) {
    read = readStatus(pin).finally(() => reading.delete(pin));
    reading.set(pin, read);
  }
  if (!last) return read;

  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('slow')), WAIT_MS);
  });
  try {
    return await Promise.race([read, late]);
  } catch {
    last.until = Date.now() + FRESH_MS;
    return last.status;
  } finally {
    clearTimeout(timer);
    // A read that was given up on still ends, and may fail
    read.catch(() => undefined);
  }
}

// Which sites listen to a switch. Kept in memory and written now and then: it changes with every visitor.
const seen = new Map<string, Map<string, string>>();
let timer: NodeJS.Timeout | undefined;
let soon = false;

export function noteSite(pin: string, origin: string | undefined): void {
  if (!origin || origin.length > 200 || !/^https?:\/\/[^\s/]+$/.test(origin)) return;
  let sites = seen.get(pin);
  if (!sites) seen.set(pin, (sites = new Map()));
  const isNew = !sites.has(origin);
  if (isNew && sites.size >= MAX_ORIGINS) sites.delete(sites.keys().next().value!);
  // Deleted first, so the map stays in the order of the last visit
  sites.delete(origin);
  sites.set(origin, new Date().toISOString());

  // A site that shows up for the first time is what someone setting it up is waiting for
  if (!timer || (isNew && !soon)) saveIn(isNew ? 2_000 : 60_000);
}

function saveIn(ms: number): void {
  clearTimeout(timer);
  soon = ms < 60_000;
  timer = setTimeout(() => void saveSites(), ms);
  timer.unref();
}

const written = new Map<string, string>();

export async function saveSites(): Promise<void> {
  timer = undefined;
  soon = false;
  for (const [pin, sites] of seen) {
    const latest = [...sites.values()].pop()!;
    if (written.get(pin) === latest) {
      // Nobody came since the last time
      seen.delete(pin);
      written.delete(pin);
      continue;
    }
    try {
      const table = () => supabaseAdmin.from('servx_repositories');
      const { data, error } = await table().select('seen_origins').eq('servx_pin', pin).maybeSingle();
      if (error) throw error;
      if (!data) {
        seen.delete(pin);
        continue;
      }
      const merged = Object.entries<string>({ ...data.seen_origins, ...Object.fromEntries(sites) })
        .sort(([, a], [, b]) => b.localeCompare(a))
        .slice(0, MAX_ORIGINS);
      const { error: writeError } = await table().update({ seen_origins: Object.fromEntries(merged) }).eq('servx_pin', pin);
      if (writeError) throw writeError;
      written.set(pin, latest);
    } catch (err: any) {
      console.warn('[Repositories] Could not save which sites listen:', err.message);
      saveIn(10_000);
    }
  }
}
