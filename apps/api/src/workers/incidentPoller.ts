import { HOSTING_DB_NAME_TO_KEY } from '@servx/config';

import { supabaseAdmin } from '../utils/supabaseAdmin';
import { getHostingProviderStatus } from '../domains/connections/service';
import { mapWithConcurrency } from '../domains/exposure/discovery';

const POLL_INTERVAL_MS = 5 * 60 * 1000;
const POLL_CONCURRENCY = 5;
let pollTimer: ReturnType<typeof setInterval> | null = null;

/** Reads every hosting account anew. That stores failed deployments, tells the owner, and keeps the page's copy fresh. */
export async function pollAllConnections(): Promise<void> {
  const { data: connections, error } = await supabaseAdmin.from('hosting_vault').select('id, user_id, provider');
  if (error) {
    console.error('[Poller] Hosting accounts could not be listed:', error.message);
    return;
  }

  await mapWithConcurrency(connections ?? [], POLL_CONCURRENCY, async ({ id, user_id, provider }) => {
    const providerKey = HOSTING_DB_NAME_TO_KEY[String(provider)];
    if (!providerKey) return;
    await getHostingProviderStatus(user_id, providerKey, true, id).catch((err) => {
      console.warn(`[Poller] Connection ${id} could not be read:`, err.message);
    });
  });
}

/** Runs on boot, then every POLL_INTERVAL_MS. */
export function startIncidentPoller(): void {
  if (pollTimer) return;
  console.log(`[Poller] ✅ Incident reconciliation poller started (interval: ${POLL_INTERVAL_MS / 1000}s)`);
  const run = () => void pollAllConnections().catch((err) => console.error('[Poller] Sweep failed:', err.message));
  run();
  pollTimer = setInterval(run, POLL_INTERVAL_MS);
}

/** For graceful shutdown. */
export function stopIncidentPoller(): void {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}
