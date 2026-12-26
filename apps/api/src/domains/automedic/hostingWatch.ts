import { HOSTING_DB_NAME_TO_KEY, HOSTING_PROVIDERS } from '@servx/config';
import type { HostingDeployment } from '@servx/types';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { mapWithConcurrency } from '../exposure/discovery';
import { readVaultConfig } from '../webhooks/providerWebhooks';
import { recordRuns, type Run } from './incidents';

/** Accounts that report failures themselves are only read this often, as a safety net. */
const WITH_REPORTS = 5 * 60 * 1000;
const lastRead = new Map<string, number>();

const toRun = (d: HostingDeployment): Run => ({
  id: d.id,
  name: d.name ?? 'Unknown service',
  group: `${d.serviceId ?? d.name} ${d.branch ?? ''} ${d.production === false ? 'preview' : ''}`,
  ok: d.state === 'READY' ? true : d.state === 'ERROR' ? false : null,
  at: Number(d.created ?? Date.now()),
  error: d.error ?? 'the provider gave no reason',
  production: d.production,
  repo: d.repo,
  sha: d.sha,
  branch: d.branch,
  message: d.commit,
  url: d.consoleUrl,
  serviceId: d.serviceId,
  rollback: d.rollback,
});

/** Turns the deployments of an account into incidents. Never fails the page that asked for the account. */
export async function syncDeployments(uid: string, connectionId: string, providerKey: string, deployments: HostingDeployment[]): Promise<number> {
  try {
    const label = HOSTING_PROVIDERS[providerKey]?.label ?? providerKey;
    return await recordRuns({ uid, source: providerKey, label, connectionId, runs: deployments.map(toRun) });
  } catch (err: any) {
    console.error('[Auto-Medic] Failed deployments could not be stored:', err.message);
    return 0;
  }
}

/** Reads the hosting accounts that are due: all of one user, or of everyone. */
export async function checkHosting(uid?: string): Promise<void> {
  // Loaded here: reading an account ends in this folder again
  const { getHostingProviderStatus } = await import('../connections/service');
  let query = supabaseAdmin.from('hosting_vault').select('id, user_id, provider, encrypted_config, iv');
  if (uid) query = query.eq('user_id', uid);
  const { data, error } = await query;
  if (error) throw error;

  const due = (data ?? []).filter((row: any) => {
    if (uid) return true;
    try {
      return !readVaultConfig(row).webhookId || (lastRead.get(row.id) ?? 0) < Date.now() - WITH_REPORTS;
    } catch {
      return false; // the page tells the user that this key cannot be read
    }
  });
  await mapWithConcurrency(due, 5, async (row: any) => {
    const providerKey = HOSTING_DB_NAME_TO_KEY[String(row.provider)];
    if (!providerKey) return;
    lastRead.set(row.id, Date.now());
    await getHostingProviderStatus(row.user_id, providerKey, true, row.id).catch((err: Error) =>
      console.warn(`[Auto-Medic] Hosting account ${row.id} could not be read:`, err.message)
    );
  });
}
