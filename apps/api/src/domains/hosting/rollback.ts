import { HOSTING_DB_NAME_TO_KEY, HOSTING_PROVIDERS } from '@servx/config';
import { ConflictError, NotFoundError, ValidationError } from '@servx/errors';
import type { HostingVersions, RollbackProgress } from '@servx/types';

import { cacheDelPattern } from '../../core/services/redisCache';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { auditEmitter } from '../operations/auditEmitter';
import { readVaultConfig } from '../webhooks/providerWebhooks';
import { PROVIDERS, toHostingError, type HostingProvider } from './providers';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Asks the provider of one of the user's own accounts. Accounts that a team owner shares are for looking only. */
async function withAccount<T>(uid: string, connectionId: string, run: (rollback: NonNullable<HostingProvider['rollback']>, token: string, label: string) => Promise<T>): Promise<T> {
  const { data, error } = UUID.test(connectionId)
    ? await supabaseAdmin.from('hosting_vault').select('provider, encrypted_config, iv').eq('id', connectionId).eq('user_id', uid).maybeSingle()
    : { data: null, error: null };
  if (error) throw error;
  if (!data) throw new NotFoundError('This hosting account is not connected. Only its owner can choose the version that is online.');

  const key = HOSTING_DB_NAME_TO_KEY[data.provider];
  const { label } = HOSTING_PROVIDERS[key];
  const { rollback } = PROVIDERS[key];
  if (!rollback) throw new ValidationError(`${label} does not let other tools go back to an earlier version.`);
  const { token } = readVaultConfig(data);
  if (!token) throw new NotFoundError('The saved API key cannot be read. Disconnect this account and connect it again.');
  try {
    return await run(rollback, token, label);
  } catch (err) {
    throw toHostingError(label, err);
  }
}

export const listVersions = (uid: string, connectionId: string, serviceId: string): Promise<HostingVersions> =>
  withAccount(uid, connectionId, async (rollback, token, label) => ({ label, ...(await rollback.versions(token, serviceId)) }));

/** The next look at the account asks the provider. */
const forget = (uid: string) => cacheDelPattern(`hosting:status:${uid}:*`).catch((err) => console.warn('[Rollback] The cache was not cleared:', err.message));

const starting = new Set<string>();

/** Puts a version online again. The answer is what `followRollback` needs. */
export async function startRollback(uid: string, connectionId: string, serviceId: string, versionId: string, name: string): Promise<string> {
  const lock = `${connectionId} ${serviceId}`;
  if (starting.has(lock)) throw new ConflictError('This service is changing its version already.');
  starting.add(lock);
  try {
    return await withAccount(uid, connectionId, async (rollback, token, label) => {
      // Read anew: the page may have been open for hours, and the id comes from the browser
      const { versions } = await rollback.versions(token, serviceId);
      const version = versions.find((v) => v.id === versionId);
      if (!version) throw new NotFoundError(`${label} no longer lists this version. Close this window and look again.`);
      if (version.online) throw new ConflictError('This version is online already.');
      if (version.refused) throw new ConflictError(version.refused);

      const online = versions.find((v) => v.online);
      const newer = !!online && (version.created ?? 0) > (online.created ?? 0);
      const ref = await rollback.start(token, serviceId, versionId, newer);
      const what = version.sha?.slice(0, 7) ?? version.commit ?? versionId;
      console.log(`[Rollback] ${label} ${serviceId}: ${online?.id ?? 'nothing'} → ${versionId}`);
      auditEmitter.log(uid, 'task', `${label}: putting version ${what} of ${name || 'a service'} online`);
      await forget(uid);
      return ref;
    });
  } finally {
    starting.delete(lock);
  }
}

export async function followRollback(uid: string, connectionId: string, serviceId: string, versionId: string, ref: string): Promise<RollbackProgress> {
  const progress = await withAccount(uid, connectionId, (rollback, token) => rollback.progress(token, serviceId, versionId, ref));
  if (progress.state !== 'running') await forget(uid);
  return progress;
}
