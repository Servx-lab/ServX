import { ConflictError, NotFoundError } from '@servx/errors';

import { Admin, AccessControl, User } from './model';
import type {
  AdminDoc,
  AdminRecord,
  AdminResource,
  DbResource,
  Permissions,
  RepoResource,
  ServerResource,
} from './types';

import { getGithubToken, fetchRepos } from '../github/service';
import { listAuthUsers } from '../users/service';
import { supabaseAdmin } from '../../utils/supabaseAdmin';

const HOSTING_PROVIDERS = new Set(['Vercel', 'Render', 'Railway', 'DigitalOcean', 'Fly.io', 'AWS']);
const DATABASE_PROVIDERS = new Set([
  'Firebase',
  'MongoDB',
  'Supabase',
  'MySQL',
  'PostgreSQL',
  'AWS RDS',
  'Oracle',
  'Redis',
  'MariaDB',
]);

function defaultPermissions(): Permissions {
  return {
    repos: [],
    dbs: [],
    global: {
      isFullControl: false,
      canBanIPs: false,
      canViewDeviceUUIDs: false,
      canAccessHosting: false,
      canAccessGithub: false,
      canAccessDatabases: false,
    },
    granularAllow: null,
  };
}

export async function inviteUserAsAdmin(email: string, role: string): Promise<AdminRecord> {
  const wanted = email.trim().toLowerCase();
  const userRecord = (await listAuthUsers()).find((u) => u.email?.toLowerCase() === wanted);

  if (!userRecord) {
    throw new NotFoundError('User must sign up first');
  }

  const id = userRecord.id;
  const existingAdmin = await (Admin as any).findOne({ id });
  if (existingAdmin) {
    throw new ConflictError('User is already an administrator');
  }

  const newAdmin = new (Admin as any)({
    id,
    email,
    role,
    addedAt: new Date(),
  });
  await newAdmin.save();

  return {
    id,
    email,
    role,
    addedAt: newAdmin.addedAt?.toISOString?.() ?? new Date().toISOString(),
  };
}

export async function listAdmins(): Promise<AdminRecord[]> {
  const admins = await (Admin as any).find().sort({ addedAt: -1 });
  const userIds = admins.map((a: any) => a.id);

  // 1. Fetch from MongoDB (Secondary/Legacy source)
  const mongoUsers = await (User as any).find({ id: { $in: userIds } });
  const mongoMap = new Map(mongoUsers.map((u: any) => [u.id, u]));

  // 2. Fetch from Supabase (Primary source for profiles)
  const { data: supabaseProfiles } = await supabaseAdmin
    .from('user_profiles')
    .select('id, avatar_url, display_name')
    .in('id', userIds);
  const supabaseMap = new Map((supabaseProfiles || []).map((p: any) => [p.id, p]));

  return admins.map((a: any) => {
    const mongoUser = mongoMap.get(a.id) as any;
    const supabaseProfile = supabaseMap.get(a.id) as any;
    
    // Prefer Supabase avatar, fall back to MongoDB
    const avatarUrl = supabaseProfile?.avatar_url || mongoUser?.avatarUrl;

    return {
      id: a.id,
      email: a.email,
      role: a.role,
      avatarUrl,
      name: supabaseProfile?.display_name || mongoUser?.name || undefined,
      addedAt: a.addedAt?.toISOString?.() ?? String(a.addedAt),
    };
  });
}

export async function revokeAdmin(id: string): Promise<void> {
  const target = await (Admin as any).findOne({ id });
  if (!target) {
    throw new NotFoundError('Admin not found');
  }
  if (target.role === 'owner' && (await (Admin as any).countDocuments({ role: 'owner' })) <= 1) {
    throw new ConflictError('The team needs at least one owner.');
  }

  // Permissions first, so a failure cannot leave them behind for someone who is no longer on the team
  const { error } = await supabaseAdmin.from('team_access_control').delete().eq('user_id', id);
  if (error) throw error;
  await (AccessControl as any).deleteMany({ userId: id });
  await (Admin as any).deleteOne({ id });
}

export async function getAdminPermissions(ownerId: string, userId: string): Promise<Permissions> {
  const { data, error } = await supabaseAdmin
    .from('team_access_control')
    .select('permissions')
    .eq('owner_id', ownerId)
    .eq('user_id', userId)
    .single();

  if (error || !data?.permissions) {
    // Fallback to MongoDB if Supabase record not found yet (for migration)
    const found = await (AccessControl as any).findOne({ ownerId, userId });
    if (found?.permissions) {
      return {
        ...(typeof found.toObject === 'function' ? found.toObject().permissions : found.permissions),
      } as Permissions;
    }
    return defaultPermissions();
  }

  const p = data.permissions as Permissions;
  if (p.granularAllow === undefined) {
    p.granularAllow = null;
  }
  return p;
}

export async function updateAdminPermissions(
  ownerId: string,
  userId: string,
  permissions: Permissions
): Promise<Permissions> {
  // 1. MongoDB copy first: its schema refuses malformed permissions before the primary record changes
  await (AccessControl as any).findOneAndUpdate(
    { ownerId, userId },
    { permissions },
    { upsert: true, new: true }
  );

  // 2. Supabase is the primary record, so a failed write is a failed save
  const { error } = await supabaseAdmin
    .from('team_access_control')
    .upsert({
      owner_id: ownerId,
      user_id: userId,
      permissions: permissions,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_id,user_id' });

  if (error) throw error;

  return permissions;
}

export async function getAdminResources(
  adminRecord: AdminDoc
): Promise<AdminResource> {
  // 1. Fetch DB and Hosting Connections from Vault
  const [dbRes, hostingRes] = await Promise.all([
    supabaseAdmin.from('db_vault').select('id, name, provider').eq('user_id', adminRecord.id),
    supabaseAdmin.from('hosting_vault').select('id, name, provider').eq('user_id', adminRecord.id),
  ]);

  const databases: DbResource[] = (dbRes.data || []).map(d => ({
    id: d.id,
    name: d.name,
    provider: d.provider,
  }));

  // 2. Fetch Services/Deployments for each Hosting Connection
  const allDeployments: ServerResource[] = [];
  const connections = hostingRes.data || [];
  
  // We use the hosting service to fetch the actual services inside each connection
  const { getHostingProviderStatus } = require('../connections/service');
  const { HOSTING_PROVIDERS: HP_CONFIG } = require('@servx/config');

  await Promise.all(connections.map(async (conn) => {
    try {
      // Find the provider key (e.g. 'vercel') from the dbName (e.g. 'Vercel')
      const providerKey = Object.keys(HP_CONFIG).find(
        key => HP_CONFIG[key].dbName === conn.provider
      );

      if (providerKey) {
        const status = await getHostingProviderStatus(adminRecord.id, providerKey, false, conn.id);
        if (status.connected) {
          const services = status.services || [];
          services.forEach((s: any) => {
            allDeployments.push({
              id: s.id,
              name: s.name,
              provider: conn.provider,
              // We'll try to guess or use metadata if available in future
              // For now, let's assume the service name or its linked repo info
              repo_full_name: s.repo_full_name || s.metadata?.repo_full_name
            });
          });
        }
      }
    } catch (err) {
      console.error(`[Admin] Failed to fetch services for ${conn.name}:`, err);
    }
  }));

  // 3. Fetch GitHub Repos
  let repos: RepoResource[] = [];
  const github = await getGithubToken(adminRecord.id).catch(() => null);

  if (github) {
    try {
      const { accessToken } = github;
      repos = (await fetchRepos(accessToken)).map((repo) => ({
        name: repo.name,
        full_name: repo.full_name,
        deployments: [] // Will be populated below
      }));
    } catch (error) {
      console.error('Failed to fetch GitHub repos for resources:', (error as any)?.message || error);
    }
  }

  // 4. Map Deployments to Repos and group Standalone
  const standaloneDeployments: ServerResource[] = [];
  
  allDeployments.forEach(depl => {
    // Try to find a matching repo. 
    // Logic: Exact match on repo_full_name, OR name match (e.g. repo 'servx' matches vercel project 'servx')
    const matchingRepo = repos.find(r => 
      r.full_name === depl.repo_full_name || 
      r.name.toLowerCase() === depl.name.toLowerCase()
    );

    if (matchingRepo) {
      matchingRepo.deployments.push(depl);
    } else {
      standaloneDeployments.push(depl);
    }
  });

  return {
    databases,
    repos,
    standaloneDeployments,
  };
}

/**
 * Returns permissions for a given user under a given owner.
 * If the user is the owner themselves, they get full control.
 */
export async function getEffectivePermissions(
  ownerId: string,
  userId: string
): Promise<Permissions> {
  if (ownerId === userId) {
    return {
      repos: [],
      dbs: [],
      global: {
        isFullControl: true,
        canBanIPs: true,
        canViewDeviceUUIDs: true,
        canAccessHosting: true,
        canAccessGithub: true,
        canAccessDatabases: true,
      },
      granularAllow: null,
    };
  }
  return getAdminPermissions(ownerId, userId);
}

/**
 * The team owner who shared resources with this user, and what they may see.
 * Null for owners and for people who are not on a team: they only work on their own resources.
 */
export async function getTeamGrant(userId: string): Promise<{ ownerId: string; permissions: Permissions } | null> {
  const member = await (Admin as any).findOne({ id: userId }).select('role');
  if (!member || member.role === 'owner') return null;

  // shortcut: a teammate follows the latest owner who granted them access; merge grants if a team ever has several granting owners
  const { data } = await supabaseAdmin
    .from('team_access_control')
    .select('owner_id')
    .eq('user_id', userId)
    .neq('owner_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1);
  let ownerId: string | undefined = data?.[0]?.owner_id;
  if (!ownerId) {
    const row = await (AccessControl as any).findOne({ userId, ownerId: { $ne: userId } }).select('ownerId');
    ownerId = row?.ownerId ? String(row.ownerId) : undefined;
  }
  if (!ownerId) return null;

  return { ownerId, permissions: await getAdminPermissions(ownerId, userId) };
}

/** Whether a permission set lets someone see one connection. Only a missing allow list means no limit. */
export function canSeeConnection(permissions: Permissions, id: string, kind: 'hosting' | 'database'): boolean {
  const { global, granularAllow } = permissions;
  if (global.isFullControl) return true;
  if (kind === 'hosting') {
    return global.canAccessHosting && (!granularAllow?.serverIds || granularAllow.serverIds.includes(id));
  }
  return global.canAccessDatabases && (!granularAllow?.databaseIds || granularAllow.databaseIds.includes(id));
}

/**
 * Whose vault holds this connection for this user: their own, or the owner's who shared it with them.
 * Falls back to the user, so a connection they cannot see stays "not found".
 */
export async function resolveConnectionOwner(
  userId: string,
  connectionId: string,
  kind: 'hosting' | 'database'
): Promise<string> {
  if (!connectionId) return userId;
  const table = kind === 'hosting' ? 'hosting_vault' : 'db_vault';
  const { data: own } = await supabaseAdmin
    .from(table)
    .select('id')
    .eq('id', connectionId)
    .eq('user_id', userId)
    .maybeSingle();
  if (own) return userId;

  const grant = await getTeamGrant(userId);
  return grant && canSeeConnection(grant.permissions, connectionId, kind) ? grant.ownerId : userId;
}
