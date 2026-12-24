import { HOSTING_PROVIDERS, HOSTING_DB_NAME_TO_KEY } from '@servx/config';
import type { HostingProviderKey } from '@servx/config';
import type {
  ConnectionResponse,
  ConnectionListItem,
  HostingAccountStatus,
  HostingDeployment,
  HostingService,
  HostingStatusResponse,
  UserConnectionProvider,
  HostingEnvVariable,
} from '@servx/types';
import { ConflictError, NotFoundError, ValidationError } from '@servx/errors';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { cacheGet, cacheSet, cacheDelPattern } from '../../core/services/redisCache';
import { encrypt } from '@servx/crypto';
import cloudinary from '../../config/cloudinary';
import { mapWithConcurrency } from '../exposure/discovery';
import { PROVIDERS, toHostingError, type HostingOverview, type HostingProvider } from '../hosting/providers';
import { auditEmitter } from '../operations/auditEmitter';
import { readVaultConfig, registerProviderWebhook, removeProviderWebhook } from '../webhooks/providerWebhooks';

export { supabaseAdmin };

const HOSTING_CACHE_TTL = 6 * 60; // the incident poller reads every account anew each 5 minutes
const CHANGING_CACHE_TTL = 25; // while something deploys, or when the provider failed
const MAX_DEPLOYMENTS = 60;
const MAX_INCIDENTS = 7; // failed deployments kept per account
const hostingStatusKey = (uid: string, provider: string, connectionId?: string) => 
  connectionId ? `hosting:status:${uid}:${provider}:${connectionId}` : `hosting:status:${uid}:${provider}`;

/** After an account is added, renamed or removed, or the old list would be shown for up to 5 minutes. */
const clearHostingStatusCache = (uid: string) => cacheDelPattern(`hosting:status:${uid}:*`);

// Deduplication Map to prevent "Cache Stampede"
const pendingRequests = new Map<string, Promise<HostingStatusResponse>>();

function getVaultTable(provider: string): 'db_vault' | 'hosting_vault' {
  const hostingDbNames = Object.values(HOSTING_PROVIDERS).map(p => p.dbName);
  return hostingDbNames.includes(provider) ? 'hosting_vault' : 'db_vault';
}

/**
 * Ensures a entry exists in user_profiles before inserting dependent rows.
 * This prevents foreign key constraint violations (23503).
 */
async function ensureUserProfile(uid: string, email: string): Promise<void> {
  const { data: profile } = await supabaseAdmin
    .from('user_profiles')
    .select('id')
    .eq('id', uid)
    .single();

  if (!profile) {
    console.log(`[Connections] Creating fallback profile for UID: ${uid}`);
    const { error } = await supabaseAdmin.from('user_profiles').upsert({
      id: uid,
      email: email,
      display_name: email.split('@')[0],
      avatar_url: '',
    });
    if (error) throw error;
  }
}

// ─── Generic connections ──────────────────────────────────────────────────────

export async function saveConnection(
  ownerUid: string,
  email: string,
  name: string,
  provider: UserConnectionProvider,
  config: Record<string, unknown>
): Promise<ConnectionResponse> {
  await ensureUserProfile(ownerUid, email);
  const table = getVaultTable(provider);
  const configString = JSON.stringify(config);
  
  // Re-enabling manual encryption for all vault entries
  const { iv, content: encryptedConfig } = encrypt(configString);

  const { data, error } = await supabaseAdmin
    .from(table)
    .insert({
      name,
      user_id: ownerUid,
      provider: provider,
      encrypted_config: encryptedConfig,
      iv: iv,
    })
    .select()
    .single();

  if (error || !data) throw error || new Error('Failed to insert connection');

  const connectionData = data as any;

  return {
    message: 'Connection saved successfully',
    connection: {
      _id: connectionData.id,
      name: connectionData.name,
      provider: connectionData.provider as UserConnectionProvider,
      createdAt: connectionData.created_at,
    },
  };
}

export async function getUserConnections(ownerUid: string): Promise<ConnectionListItem[]> {
  const [dbRes, hostingRes] = await Promise.all([
    supabaseAdmin.from('db_vault').select('id, name, provider, created_at, status').eq('user_id', ownerUid),
    supabaseAdmin.from('hosting_vault').select('*').eq('user_id', ownerUid),
  ]);

  // An unreadable vault is not an empty one
  const readError = dbRes.error || hostingRes.error;
  if (readError) throw readError;

  const dbConns: ConnectionListItem[] = (dbRes.data || []).map(d => ({
    _id: d.id,
    name: d.name,
    provider: d.provider as UserConnectionProvider,
    status: d.status,
    isActive: true,
    createdAt: d.created_at,
  }));

  const hostingConns: ConnectionListItem[] = (hostingRes.data || []).map(d => ({
    _id: d.id,
    name: d.name,
    alias: d.alias,
    provider: d.provider as UserConnectionProvider,
    isActive: true,
    createdAt: d.created_at,
    avatarUrl: d.avatar_url,
  }));

  return [...dbConns, ...hostingConns];
}

export async function updateConnectionAlias(id: string, ownerUid: string, alias: string): Promise<void> {
  if (!alias || alias.trim() === '') {
      throw new ValidationError('Alias cannot be empty');
  }

  // Assuming alias is currently only on hosting_vault
  const { data: renamed, error } = await supabaseAdmin
    .from('hosting_vault')
    .update({ alias: alias.trim() })
    .eq('id', id)
    .eq('user_id', ownerUid)
    .select('id');
    
  if (error) {
    if (error.code === '23505') { // Unique constraint violation
        throw new ValidationError('An API key with this alias already exists for this provider.');
    }
    throw new Error('Failed to update alias');
  }
  if (!renamed?.length) throw new NotFoundError('Connection not found.');
  await clearHostingStatusCache(ownerUid);
}

export async function deleteConnection(id: string, ownerUid: string): Promise<void> {
  // Try both vaults
  const [{ data: dbRows, error: dbError }, { data: hostingRows, error: hostingError }] = await Promise.all([
    supabaseAdmin.from('db_vault').delete().eq('id', id).eq('user_id', ownerUid).select('id'),
    supabaseAdmin.from('hosting_vault').delete().eq('id', id).eq('user_id', ownerUid).select('provider, encrypted_config, iv'),
  ]);

  if (!dbRows?.length && !hostingRows?.length) {
    throw dbError || hostingError || new NotFoundError('Connection not found or already deleted');
  }

  if (hostingRows?.length) await clearHostingStatusCache(ownerUid);
  await Promise.all((hostingRows || []).map(removeProviderWebhook));

  // Attempt to delete any associated avatar from Cloudinary
  try {
    const publicId = `servx/avatars/${ownerUid}/${id}`;
    await cloudinary.uploader.destroy(publicId);
  } catch (err: any) {
    console.warn('[Cloudinary Delete Error] Could not delete avatar for', id, err.message);
  }
}

export async function uploadAvatar(
  id: string,
  ownerUid: string,
  fileBuffer: Buffer
): Promise<{ avatarUrl: string }> {
  // 1. Fetch existing connection to check for an old avatar
  const { data: connection } = await supabaseAdmin
    .from('hosting_vault')
    .select('avatar_url')
    .eq('id', id)
    .eq('user_id', ownerUid)
    .single();

  // 2. Explicitly destroy the old avatar to prevent storage leaks from format changes
  if (connection?.avatar_url) {
    try {
      // The publicId pattern we use is: servx/avatars/{ownerUid}/{id}
      const publicId = `servx/avatars/${ownerUid}/${id}`;
      await cloudinary.uploader.destroy(publicId);
      console.log(`[Cloudinary] Successfully destroyed old avatar: ${publicId}`);
    } catch (err: any) {
      console.warn('[Cloudinary] Failed to delete previous avatar during replacement:', err.message);
    }
  }

  // 3. We stream the new buffer to Cloudinary
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `servx/avatars/${ownerUid}`,
        public_id: id,
        overwrite: true,
        resource_type: 'image',
      },
      async (error, result) => {
        if (error) {
          console.error('[Cloudinary Upload Error]', error);
          return reject(new Error('Failed to upload image'));
        }
        if (!result) {
          return reject(new Error('No result from Cloudinary'));
        }
        
        // Save URL to Supabase
        const avatarUrl = result.secure_url;
        const { error: dbError } = await supabaseAdmin
          .from('hosting_vault')
          .update({ avatar_url: avatarUrl })
          .eq('id', id)
          .eq('user_id', ownerUid);

        if (dbError) {
          console.error('[Supabase Update Error]', dbError);
          return reject(new Error('Failed to update avatar in database'));
        }

        await clearHostingStatusCache(ownerUid);
        resolve({ avatarUrl });
      }
    );

    uploadStream.end(fileBuffer);
  });
}

// ─── Hosting providers ────────────────────────────────────────────────────────

export async function getHostingProviderAccountsList(
  ownerUid: string,
  providerKey: HostingProviderKey
): Promise<any[]> {
  const providerInfo = HOSTING_PROVIDERS[providerKey];
  if (!providerInfo) return [];

  const { data: connections, error } = await supabaseAdmin
    .from('hosting_vault')
    .select('id, name, alias, avatar_url, created_at')
    .eq('user_id', ownerUid)
    .eq('provider', providerInfo.dbName)
    .order('created_at', { ascending: false });

  if (error) throw error;
  
  return connections.map(c => ({
    connectionId: c.id,
    alias: c.alias || c.name || 'Default',
    avatarUrl: c.avatar_url,
    createdAt: c.created_at
  }));
}

export async function getHostingProviderStatus(
  ownerUid: string,
  providerKey: HostingProviderKey,
  forceRefresh: boolean = false,
  connectionId?: string
): Promise<HostingStatusResponse> {
  const cacheKey = hostingStatusKey(ownerUid, providerKey, connectionId);
  
  // 0. Request Deduplication (Layer 0)
  // If a request for this user+provider+connection is already in-flight, return that promise.
  const existing = pendingRequests.get(cacheKey);
  if (existing && !forceRefresh) {
    return existing;
  }

  const promise = performHostingStatusFetch(ownerUid, providerKey, forceRefresh, connectionId);
  pendingRequests.set(cacheKey, promise);

  try {
    const result = await promise;
    return result;
  } finally {
    pendingRequests.delete(cacheKey);
  }
}

const ATTENTION = ['failed', 'crashed', 'blocked', 'deploying'];
const rank = (service: HostingService) => (ATTENTION.indexOf(service.status) + ATTENTION.length + 1) % (ATTENTION.length + 1);

/** What needs attention first, then the latest. */
const arrange = ({ user, services, deployments, notice }: HostingOverview): HostingOverview => ({
  user,
  services: [...services].sort((a, b) => rank(a) - rank(b) || Number(b.updatedAt ?? 0) - Number(a.updatedAt ?? 0)),
  deployments: [...deployments].sort((a, b) => Number(b.created ?? 0) - Number(a.created ?? 0)).slice(0, MAX_DEPLOYMENTS),
  notice,
});

async function readAccount(ownerUid: string, providerKey: HostingProviderKey, row: any): Promise<HostingAccountStatus> {
  const account = {
    connectionId: row.id,
    alias: row.alias || row.name || 'Default',
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
  const { label } = HOSTING_PROVIDERS[providerKey];

  let token: string | undefined;
  try {
    token = readVaultConfig(row).token;
  } catch (err: any) {
    console.error(`[Hosting] The key of connection ${row.id} cannot be decrypted:`, err.message);
  }
  if (!token) return { ...account, services: [], deployments: [], error: 'The saved API key cannot be read. Disconnect this account and connect it again.' };

  try {
    const overview = arrange(await PROVIDERS[providerKey].overview(token));
    await syncDeploymentIncidents(ownerUid, row.id, providerKey, overview.deployments.filter((d) => d.state === 'ERROR'));
    return { ...account, ...overview };
  } catch (err) {
    const reason = toHostingError(label, err) as Error & { statusCode?: number };
    // Anything but an answer of the provider is a mistake of ours: log it, and keep its text off the page
    const expected = reason.statusCode === 422;
    console[expected ? 'warn' : 'error'](`[Hosting] ${label} connection ${row.id}:`, expected ? reason.message : reason);
    return { ...account, services: [], deployments: [], error: expected ? reason.message : `ServX could not read the answer of ${label}.` };
  }
}

async function performHostingStatusFetch(
  ownerUid: string,
  providerKey: HostingProviderKey,
  forceRefresh: boolean,
  connectionId?: string
): Promise<HostingStatusResponse> {
  const cacheKey = hostingStatusKey(ownerUid, providerKey, connectionId);

  if (!forceRefresh) {
    const cached = await cacheGet<HostingStatusResponse>(cacheKey).catch(() => null);
    if (cached) return cached;
  }

  let query = supabaseAdmin
    .from('hosting_vault')
    .select('*')
    .eq('user_id', ownerUid)
    .eq('provider', HOSTING_PROVIDERS[providerKey].dbName);
  if (connectionId) query = query.eq('id', connectionId);

  const { data: rows, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  if (!rows?.length) return { connected: false };

  const accounts = await mapWithConcurrency(rows, 4, (row) => readAccount(ownerUid, providerKey, row));
  const result: HostingStatusResponse = { connected: true, accounts };

  const changing = accounts.some(
    (a) => a.error || a.services.some((s) => s.status === 'deploying') || a.deployments.some((d) => ['BUILDING', 'QUEUED'].includes(d.state))
  );
  await cacheSet(cacheKey, result, changing ? CHANGING_CACHE_TTL : HOSTING_CACHE_TTL).catch((err) => {
    console.warn(`[Hosting] Cache update failed:`, err.message);
  });
  return result;
}

/**
 * Stores failed deployments as incidents, and tells the owner once about each new one.
 * The page, the poller and the webhooks all report here, so the same failure arrives many times.
 * Returns how many were new.
 */
export async function syncDeploymentIncidents(
  ownerUid: string,
  connectionId: string,
  providerKey: string,
  failed: Pick<HostingDeployment, 'id' | 'name' | 'state' | 'created' | 'commit' | 'error'>[]
): Promise<number> {
  if (!failed.length) return 0;
  const label = HOSTING_PROVIDERS[providerKey]?.label ?? providerKey;

  try {
    const { data: known, error: readError } = await supabaseAdmin
      .from('incidents')
      .select('id, timestamp')
      .eq('method', 'DEPLOY')
      .eq('user_id', ownerUid)
      .eq('connection_id', connectionId)
      .order('timestamp', { ascending: false });
    if (readError) throw readError;

    const knownIds = new Set((known ?? []).map((row) => row.id));
    // Older failures than the ones kept would be stored, reported and removed again on every visit
    const oldest = (known ?? []).length >= MAX_INCIDENTS ? Date.parse(known![MAX_INCIDENTS - 1].timestamp) : 0;
    const added = failed
      .map((dep) => ({ dep, id: `DEP-${connectionId}-${dep.id}`, at: Number(dep.created ?? Date.now()) }))
      .filter(({ id, at }) => !knownIds.has(id) && at > oldest)
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_INCIDENTS);
    if (!added.length) return 0;

    const { data: stored, error } = await supabaseAdmin
      .from('incidents')
      .upsert(
        added.map(({ dep, id, at }) => ({
          id,
          timestamp: new Date(at).toISOString(),
          method: 'DEPLOY',
          path: `${providerKey} - ${dep.name}`,
          error_message: `Deployment failed: ${dep.error || dep.state}`,
          error_stack: dep.commit || '',
          error_code: 500,
          diagnosis: `Deployment ${dep.id} failed in state ${dep.state}.`,
          suggested_fix: `Check the build log of this deployment in Hosting & Servers.`,
          severity: 'critical',
          cached: false,
          user_id: ownerUid,
          connection_id: connectionId,
        })),
        // A diagnosis made since then stays
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select('id');
    if (error) throw error;
    if (!stored?.length) return 0;

    const { data: excess } = await supabaseAdmin
      .from('incidents')
      .select('id')
      .eq('method', 'DEPLOY')
      .eq('user_id', ownerUid)
      .eq('connection_id', connectionId)
      .order('timestamp', { ascending: false })
      .range(MAX_INCIDENTS, 50);
    if (excess?.length) await supabaseAdmin.from('incidents').delete().in('id', excess.map((row) => row.id));

    const { data: profile } = await supabaseAdmin.from('user_profiles').select('email').eq('id', ownerUid).maybeSingle();
    if (profile?.email) {
      const names = [...new Set(added.map(({ dep }) => dep.name))].slice(0, 3).join(', ');
      auditEmitter.log(profile.email, 'incident', stored.length === 1
        ? `🚨 ${label} deployment failed: ${names}`
        : `🚨 ${stored.length} failed deployments on ${label}: ${names}`);
    }
    return stored.length;
  } catch (err: any) {
    console.error('[Hosting] Failed deployments could not be stored:', err.message);
    return 0;
  }
}

/**
 * Pre-fetches hosting statuses for all connected providers for a user
 * and stores them in Redis. This is intended to be called in the background
 * during the login/sync process.
 */
export async function prefetchHostingStatuses(ownerUid: string): Promise<void> {
  try {
    // Get unique connected providers for this user
    const { data: connections } = await supabaseAdmin
      .from('hosting_vault')
      .select('provider')
      .eq('user_id', ownerUid);

    if (!connections || connections.length === 0) return;

    const uniqueProviders = [...new Set(connections.map(c => c.provider))];

    // For each provider, map the dbName back to the HostingProviderKey and fetch.
    // These are independent per-provider lookups, so run them in parallel
    // instead of sequentially awaiting each one.
    await Promise.allSettled(
      uniqueProviders.map((dbName) => {
        const providerKey = HOSTING_DB_NAME_TO_KEY[String(dbName)];
        if (!providerKey) return Promise.resolve();
        // This will call getHostingProviderStatus which will fetch and cache
        return getHostingProviderStatus(ownerUid, providerKey).catch(err => {
          console.error(`[Hosting] Pre-fetch failed for ${providerKey}:`, err.message);
        });
      })
    );
  } catch (err: any) {
    console.error(`[Hosting] Global pre-fetch failed for ${ownerUid}:`, err.message);
  }
}

/** "Acme", or "Acme 2" when the user has one of that name already. */
function freeName(wanted: string, taken: Set<string>): string {
  let name = wanted;
  for (let n = 2; taken.has(name); n++) name = `${wanted} ${n}`;
  return name;
}

export async function saveHostingToken(
  ownerUid: string,
  email: string,
  providerKey: HostingProviderKey,
  name: string,
  alias: string | undefined,
  token: string,
  extras: { edgeConfigId?: string } = {}
): Promise<ConnectionResponse> {
  const provider = PROVIDERS[providerKey];
  const { dbName, label } = HOSTING_PROVIDERS[providerKey];

  const { data: rows, error: readError } = await supabaseAdmin
    .from('hosting_vault')
    .select('alias, provider, encrypted_config, iv')
    .eq('user_id', ownerUid)
    .eq('provider', dbName);
  if (readError) throw readError;

  const existing = rows ?? [];
  const same = existing.find((row) => {
    try {
      return readVaultConfig(row).token === token;
    } catch {
      return false;
    }
  });
  if (same) throw new ConflictError(`This key is already connected as "${same.alias}".`);
  if (alias && existing.some((row) => row.alias === alias)) throw new ConflictError(`You already have a ${label} account named "${alias}". Choose another name.`);

  // Only a key that works is stored: a wrong one and a provider that is down both end here
  const { user } = await provider.overview(token).catch((err) => {
    throw toHostingError(label, err);
  });
  const finalAlias = alias || freeName(user?.name || user?.email || 'Default', new Set(existing.map((row) => row.alias)));

  await ensureUserProfile(ownerUid, email);
  const config: Record<string, unknown> = { token };
  if (providerKey === 'vercel' && extras.edgeConfigId) config.edgeConfigId = extras.edgeConfigId;

  // For alerts within seconds; without it the incident poller still finds failures
  try {
    Object.assign(config, await registerProviderWebhook(providerKey, token));
  } catch (err: any) {
    console.warn(`[Hosting] Webhook auto-registration failed for ${label}:`, err.message);
  }

  const { iv, content } = encrypt(JSON.stringify(config));
  const { data: connData, error: dbError } = await supabaseAdmin
    .from('hosting_vault')
    .insert([{ user_id: ownerUid, name, alias: finalAlias, provider: dbName, encrypted_config: content, iv }])
    .select()
    .single();
  if (dbError || !connData) {
    await removeProviderWebhook({ provider: dbName, encrypted_config: content, iv });
    throw dbError || new Error('Failed to insert hosting connection');
  }

  await clearHostingStatusCache(ownerUid);

  return {
    message: `${label} connection saved successfully`,
    connection: {
      _id: connData.id,
      name: connData.name,
      provider: dbName as UserConnectionProvider,
      createdAt: connData.created_at,
    },
  };
}

export async function deleteHostingToken(
  ownerUid: string,
  providerKey: string
): Promise<void> {
  const providerInfo = HOSTING_PROVIDERS[providerKey];
  if (!providerInfo) {
    throw new ValidationError(`Unknown provider: ${providerKey}`);
  }

  // First fetch the connections so we can delete their avatars
  const { data: connectionsToDel } = await supabaseAdmin
    .from('hosting_vault')
    .select('id')
    .eq('user_id', ownerUid)
    .eq('provider', providerInfo.dbName);

  if (connectionsToDel && connectionsToDel.length > 0) {
    for (const c of connectionsToDel) {
      try {
        await cloudinary.uploader.destroy(`servx/avatars/${ownerUid}/${c.id}`);
      } catch (err: any) {
        console.warn('[Cloudinary Bulk Delete Error]', c.id, err.message);
      }
    }
  }

  const { data: removed, error } = await supabaseAdmin
    .from('hosting_vault')
    .delete()
    .eq('user_id', ownerUid)
    .eq('provider', providerInfo.dbName)
    .select('provider, encrypted_config, iv');

  if (error) {
    throw error;
  }

  await clearHostingStatusCache(ownerUid);
  await Promise.all((removed || []).map(removeProviderWebhook));
}

// ─── One service of an account ────────────────────────────────────────────────

export async function getHostingCredentials(
  ownerUid: string,
  provider: string,
  connectionId?: string
): Promise<{ token: string; edgeConfigId?: string } | null> {
  const info = HOSTING_PROVIDERS[provider];
  if (!info) return null;

  let query = supabaseAdmin
    .from('hosting_vault')
    .select('*')
    .eq('user_id', ownerUid)
    .eq('provider', info.dbName);
  if (connectionId) query = query.eq('id', connectionId);

  const { data, error } = await query.order('created_at', { ascending: false }).limit(1).single();
  if (!data || error) return null;

  try {
    const config = readVaultConfig(data);
    return config.token ? { ...config, token: config.token } : null;
  } catch {
    return null;
  }
}

/** Asks the provider about one service with the key of the account. */
async function ask<K extends 'variables' | 'serviceLogs' | 'buildLogs'>(
  what: K,
  subject: string,
  ownerUid: string,
  providerKey: string,
  connectionId: string | undefined,
  run: (read: NonNullable<HostingProvider[K]>, token: string) => Promise<any>
) {
  const label = HOSTING_PROVIDERS[providerKey]?.label;
  if (!label) throw new ValidationError(`Unknown hosting provider: ${providerKey}`);
  const read = PROVIDERS[providerKey][what];
  if (!read) throw new ValidationError(`${label} does not offer ${subject} to other tools.`);
  const creds = await getHostingCredentials(ownerUid, providerKey, connectionId);
  if (!creds) throw new NotFoundError(`This ${label} account is not connected.`);
  try {
    return await run(read as NonNullable<HostingProvider[K]>, creds.token);
  } catch (err) {
    throw toHostingError(label, err);
  }
}

export async function getHostingEnvironmentVariables(
  ownerUid: string,
  providerKey: string,
  serviceId: string,
  connectionId?: string
): Promise<HostingEnvVariable[]> {
  const variables: HostingEnvVariable[] = await ask('variables', 'environment variables', ownerUid, providerKey, connectionId, (read, token) => read(token, serviceId));
  return variables.sort((a, b) => a.key.localeCompare(b.key));
}

export const getHostingLogs = (ownerUid: string, providerKey: string, serviceId: string, connectionId?: string): Promise<string[]> =>
  ask('serviceLogs', 'logs', ownerUid, providerKey, connectionId, (read, token) => read(token, serviceId));

export const getDeploymentLogs = (
  ownerUid: string,
  providerKey: string,
  deploymentId: string,
  serviceId: string,
  connectionId?: string
): Promise<string[]> =>
  ask('buildLogs', 'build logs', ownerUid, providerKey, connectionId, (read, token) => read(token, deploymentId, serviceId));
