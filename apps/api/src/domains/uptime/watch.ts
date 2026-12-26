import { HOSTING_DB_NAME_TO_KEY } from '@servx/config';
import type { HostingAccountStatus } from '@servx/types';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { alertUser } from '../alerts/deliver';
import { mapWithConcurrency } from '../exposure/discovery';
import { auditEmitter } from '../operations/auditEmitter';
import { checkAddress, online, type Result } from './check';
import type { Deployment } from './events';
import { AGAIN, judge, type Monitor } from './judge';

// shortcut: one round of up to 200 addresses at a time; with more than that, let several servers share them (claim_monitors allows it)
const AT_ONCE = 25;
const PER_ROUND = 200;
const DAY = 24 * 60 * 60 * 1000;
const KEEP_HOURS = 31 * DAY;
const KEEP_EVENTS = 90 * DAY;

async function must<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export type Account = HostingAccountStatus & { provider?: string };

/** The hosting accounts of a user with their services and deployments. */
export async function hostingAccounts(uid: string, fresh = false): Promise<Account[]> {
  // Loaded here: reading an account ends in the alerts, which know this folder
  const { getHostingProviderStatus } = await import('../connections/service');
  const rows = await must<{ provider: string }[]>(supabaseAdmin.from('hosting_vault').select('provider').eq('user_id', uid));
  const keys = [...new Set(rows.map((row) => HOSTING_DB_NAME_TO_KEY[row.provider]).filter(Boolean))];
  const answers = await Promise.all(keys.map((key) => getHostingProviderStatus(uid, key, fresh).catch(() => null)));
  return answers.flatMap((answer, i) => (answer?.accounts ?? []).map((account) => ({ ...account, provider: keys[i] })));
}

const hostOf = (url?: string | null) => {
  try {
    return new URL(url!).hostname;
  } catch {
    return null;
  }
};

/** What went live on this address in the day before `before`. */
export function lastDeployment(accounts: Account[], url: string, before: number): Deployment | null {
  const host = hostOf(url);
  const found = accounts.flatMap((account) => {
    const services = account.services.filter((service) => hostOf(service.url) === host);
    return account.deployments
      .filter(
        (d) => d.state === 'READY' && d.production !== false && d.created! <= before && d.created! > before - DAY && services.some((s) => (d.serviceId ? d.serviceId === s.id : d.name === s.name))
      )
      .map((d) => ({ ...d, account }));
  });
  const [last] = found.sort((a, b) => b.created! - a.created!);
  return last
    ? {
        name: last.name ?? '',
        at: new Date(last.created!).toISOString(),
        sha: last.sha,
        message: last.commit,
        url: last.repo && last.sha ? `https://github.com/${last.repo}/commit/${last.sha}` : last.consoleUrl,
        provider: last.account.provider,
        connectionId: last.account.connectionId,
        serviceId: last.serviceId,
      }
    : null;
}

async function explain(monitor: Monitor, eventId: string, since: string): Promise<void> {
  const deployment = await hostingAccounts(monitor.user_id, true)
    .then((accounts) => lastDeployment(accounts, monitor.url, Date.parse(since)))
    .catch((err) => void console.warn(`[Uptime] The deployments for ${monitor.id} could not be read:`, err.message));
  await must(supabaseAdmin.from('monitor_events').update({ deployment: deployment ?? {} }).eq('id', eventId).select('id'));
}

/** Stores what a check found, and tells the user when that is news. */
async function store(monitor: Monitor, result: Result): Promise<void> {
  const { set, events, fixed, change } = judge(monitor, result);
  const stored = await must<boolean>(
    supabaseAdmin.rpc('save_monitor_check', { p_id: monitor.id, p_claim: monitor.next_check, p_set: set, p_ok: result.ok, p_events: events, p_fixed: fixed })
  );
  if (!stored || !change) return;
  console.log(`[Uptime] ${monitor.id} is ${change}`);
  auditEmitter.log(monitor.user_id, 'incident', change === 'down' ? `🚨 ${monitor.name} is down: ${set.reason}` : `✅ ${monitor.name} is up again`);
  if (change === 'down') await explain(monitor, events[0].id, events[0].started_at);
  await alertUser(monitor.user_id);
}

let cleaned = 0;
async function clean(): Promise<void> {
  if (Date.now() - cleaned < 60 * 60 * 1000) return;
  cleaned = Date.now();
  const before = (ms: number) => new Date(Date.now() - ms).toISOString();
  await must(supabaseAdmin.from('monitor_hours').delete().lt('hour', before(KEEP_HOURS)));
  await must(supabaseAdmin.from('monitor_events').delete().lt('ended_at', before(KEEP_EVENTS)));
}

/** Checks every address that is due. */
export async function checkMonitors(): Promise<void> {
  const due = await must<Monitor[]>(supabaseAdmin.rpc('claim_monitors', { p_limit: PER_ROUND }));
  // Asked at most once per round, and only when a connection failed
  let connected: Promise<boolean> | undefined;
  await mapWithConcurrency(due, AT_ONCE, async (monitor) => {
    try {
      const result = await checkAddress(monitor);
      if (result.network && !(await (connected ??= online()))) {
        console.warn('[Uptime] ServX has no connection to the internet; what failed now does not count.');
        await must(
          supabaseAdmin.from('monitors').update({ next_check: new Date(Date.now() + AGAIN).toISOString() }).eq('id', monitor.id).eq('next_check', monitor.next_check).select('id')
        );
        return;
      }
      await store(monitor, result);
    } catch (err: any) {
      // Claimed for two minutes; it comes around again by itself
      console.error(`[Uptime] ${monitor.id} could not be stored:`, err.message);
    }
  });
  await clean();
}
