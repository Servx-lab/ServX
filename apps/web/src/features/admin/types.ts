export type AdminRole = 'owner' | 'editor' | 'viewer';

export interface UserSearchHit {
  id: string;
  email: string;
  name: string;
  username?: string;
  avatarUrl?: string;
}

export interface AdminRecord {
  id: string;
  email: string;
  role: AdminRole;
  addedAt: string;
  avatarUrl?: string;
  /** Display name from the person's profile, when they have set one */
  name?: string;
}

export interface RepoPermissions {
  name: string;
  canViewLogs: boolean;
  canViewCommits: boolean;
  canTriggerPipeline: boolean;
}

export interface DbPermissions {
  name: string;
  canView: boolean;
  canModify: boolean;
}

export interface GlobalPermissions {
  isFullControl: boolean;
  canBanIPs: boolean;
  canViewDeviceUUIDs: boolean;
  canAccessHosting: boolean;
  canAccessGithub: boolean;
  canAccessDatabases: boolean;
}

export interface GranularAllow {
  repoKeys?: string[];
  serverIds?: string[];
  databaseIds?: string[];
  maintenancePins?: string[];
}

export interface AccessPermissions {
  repos: RepoPermissions[];
  dbs: DbPermissions[];
  global: GlobalPermissions;
  granularAllow?: GranularAllow | null;
}

export interface ServerResource {
  id: string;
  name: string;
  provider: string;
}

export interface RepoResource {
  name: string;
  full_name: string;
  deployments: ServerResource[];
}

export interface AdminResource {
  databases: { id: string; name: string; provider: string }[];
  repos: RepoResource[];
  standaloneDeployments: ServerResource[];
}

export interface InviteAdminBody {
  email: string;
  role: AdminRole;
}

export interface UpdatePermissionsBody {
  userId: string;
  permissions: AccessPermissions;
}
