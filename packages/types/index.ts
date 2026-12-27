export type UserConnectionProvider =
	| 'Vercel'
	| 'Render'
	| 'DigitalOcean'
	| 'Railway'
	| 'Fly.io'
	| 'AWS'
	| 'Firebase'
	| 'MongoDB'
	| 'Supabase'
	| 'MySQL'
	| 'PostgreSQL'
	| 'AWS RDS'
	| 'Oracle'
	| 'Redis'
	| 'MariaDB';

export type ConnectionStatus = 'connected' | 'error' | 'pending';

export interface UserConnection {
	_id?: string;
	name: string;
	provider: UserConnectionProvider;
	encryptedConfig: string;
	isEncrypted: boolean;
	iv: string;
	isActive: boolean;
	lastTestedAt?: string | Date;
	ownerId: string;
	status: ConnectionStatus;
	createdAt?: string | Date;
	updatedAt?: string | Date;
}

export interface UserPermissions {
	canAccessHosting: boolean;
	canAccessGithub: boolean;
	canAccessDatabases: boolean;
}

export interface User {
	_id?: string;
	name: string;
	id: string;
	email: string;
	githubId?: string;
	githubAccessToken?: string;
	githubRefreshToken?: string;
	githubTokenExpiry?: Date | string;
	githubInstallationTokenEncrypted?: string;
	githubInstallationTokenIv?: string;
	githubInstallationId?: string;
	githubInstallationTokenUpdatedAt?: Date | string;
	avatarUrl?: string;
	username?: string;
	surname?: string;
	emailVerified?: boolean;
	role: string;
	permissions?: UserPermissions;
	createdAt?: string | Date;
}


export type DatabaseType =
	| 'Firebase'
	| 'MongoDB'
	| 'Supabase'
	| 'MySQL'
	| 'PostgreSQL'
	| 'AWS'
	| 'Oracle'
	| 'Google Sheets'
	| 'Vercel';

export interface RepoSummary {
	id: number;
	name: string;
	full_name: string;
	private: boolean;
	description: string | null;
	html_url: string;
	language: string | null;
	stargazers_count: number;
	updated_at: string;
	owner: {
		login: string;
		avatar_url: string;
	};
	/** Belongs to a team owner, who shares it with this user. */
	shared?: boolean;
}

export interface RepoDetails {
	id: number;
	name: string;
	full_name: string;
	private: boolean;
	html_url: string;
	description: string | null;
	created_at: string;
	updated_at: string;
	language: string | null;
	stars: number;
	forks: number;
	/** Without pull requests, unless `open_pulls` is null: then GitHub's count of both. */
	open_issues: number;
	open_pulls: number | null;
	owner: {
		login: string;
	};
	canSeeAccess: boolean;
}

/** Everything the GitHub page shows about one repository. */
export interface RepoOverview {
	details: RepoDetails;
	/** Commits to the default branch per day (UTC) in the last 16 weeks. `more`: the first ones are left out. */
	activity: { days: { date: string; count: number }[]; total: number; more: boolean };
	commits: { sha: string; message: string; author: string; date: string; url: string }[];
	contributors: { login: string; avatar_url: string; contributions: number; html_url: string }[];
	languages: { name: string; bytes: number }[];
	deployments: { id: number; environment: string; state?: string; created_at: string; creator?: string; creator_avatar?: string; url: string }[];
	/** Parts GitHub did not hand out, with the reason. */
	refused: Partial<Record<'commits' | 'contributors' | 'languages' | 'deployments' | 'pulls', string>>;
}

export interface RepoCollaborator {
	login: string;
	avatar_url: string;
	html_url: string;
	role: string;
}

export interface GithubStatus {
	connected: boolean;
	login?: string;
	/** Only for connections through a GitHub App: whether it is installed anywhere, and where to choose repositories. */
	app?: { installed: boolean; url: string | null };
}

export interface CreateConnectionBody {
	name: string;
	provider: UserConnectionProvider;
	config: {
		serviceAccountJson?: string;
		[key: string]: unknown;
	};
}

export interface ConnectionListItem {
	_id: string;
	name: string;
	alias?: string;
	provider: UserConnectionProvider;
	createdAt: string;
	isActive: boolean;
	lastTestedAt?: string;
	/** A team owner's connection shared with this user: read only for them */
	shared?: boolean;
}

export interface ConnectionResponse {
	message: string;
	connection: {
		_id: string;
		name: string;
		provider: UserConnectionProvider;
		createdAt: string;
	};
}

export interface HostingUser {
	username: string;
	name?: string;
	email?: string;
	avatar?: string;
}

export interface HostingService {
	id: string;
	name: string;
	type: string;
	/** One small vocabulary for all providers: live, deploying, failed, crashed, suspended, stopped, … */
	status: string;
	url?: string | null;
	/** Its page at the provider. */
	consoleUrl?: string | null;
	updatedAt?: number;
	/** Environments the user made besides production, preview and development (Vercel). */
	environments?: { id: string; name: string }[];
}

export interface HostingDeployment {
	id: string;
	serviceId?: string;
	name?: string;
	url?: string | null;
	consoleUrl?: string | null;
	/** READY, ERROR, BUILDING, QUEUED or CANCELED; other words are the provider's own. */
	state: string;
	created?: number;
	commit?: string | null;
	branch?: string | null;
	/** The GitHub repository ("owner/name") and commit it was made from. */
	repo?: string | null;
	sha?: string | null;
	/** False for previews. */
	production?: boolean;
	/** Why it failed, in one line. */
	error?: string | null;
	/** An earlier version that was put online again. */
	rollback?: boolean;
}

/** A version of a service that worked, and that can be put online again. */
export interface HostingVersion {
	id: string;
	created?: number;
	commit?: string | null;
	sha?: string | null;
	/** Where this version alone can be looked at. */
	url?: string | null;
	/** The one visitors see. */
	online: boolean;
	/** Why the provider does not put it online again. */
	refused?: string;
}

export interface HostingVersions {
	label: string;
	/** Newest first. */
	versions: HostingVersion[];
	/** A deployment is being built or started now. */
	deploying: boolean;
	/** Why the next deployment does not go online by itself, if so. */
	held?: string;
	/** What happens besides the version changing. */
	effects: string[];
	consoleUrl?: string | null;
}

export interface RollbackProgress {
	state: 'running' | 'done' | 'failed';
	error?: string;
}

/** One environment variable of a service. */
export interface HostingEnvVariable {
	key: string;
	value: string;
	target?: string;
	/** Why there is no value: some are never shown again by the provider. */
	hidden?: string;
	/** Two places with the same id use the very same entry, also when its value is hidden. */
	id?: string;
	/** The environments it is set for, where one service has several (Vercel). */
	targets?: string[];
	/** Set for previews of this branch only. */
	branch?: string;
	/** Not set on the service itself: the group or team it comes from. */
	from?: string;
	/** Set by the provider, not by the user. */
	auto?: boolean;
}

/** The variables of one service. The first of a name is the one that counts. */
export interface HostingVariables {
	variables: HostingEnvVariable[];
	/** What could not be read, so it is missing from the list. */
	notice?: string;
}

/** Where environment variables are set: a service, and where one has several, its environment. */
export interface SettingsPlace {
	provider: string;
	connectionId: string;
	serviceId: string;
	environment: string;
}

export interface SettingsPlaceInfo extends SettingsPlace {
	/** The service. */
	name: string;
	/** The environment as the user knows it. */
	environmentName?: string;
	/** "Vercel · Acme" */
	account: string;
	consoleUrl?: string | null;
}

export type SettingsSide = 'left' | 'right';

/** What is worth knowing about a variable, without its value. */
export interface SettingNote {
	kind: 'empty' | 'spaces' | 'quotes' | 'slash' | 'renamed' | 'branch' | 'localhost' | 'hidden';
	side?: SettingsSide;
	/** The other name of a renamed one, or the branch. */
	name?: string;
}

export interface SettingRow {
	key: string;
	/** hidden: set in both, and the provider does not show the value of at least one. */
	state: 'missing' | 'different' | 'hidden' | 'same';
	missingIn?: SettingsSide;
	notes: SettingNote[];
}

export interface SettingsComparison {
	rows: SettingRow[];
	/** Variables the providers set themselves. */
	leftOut: number;
	notices: { side: SettingsSide; text: string }[];
}

export interface HostingCreds {
	token: string;
	edgeConfigId?: string;
}

export interface Project {
	id: string;
	name: string;
	provider: 'vercel' | 'render';
	status: string;
	framework: string;
}

export interface HostingAccountStatus {
	connectionId: string;
	alias: string;
	avatarUrl?: string | null;
	createdAt: string;
	user?: HostingUser | null;
	services: HostingService[];
	deployments: HostingDeployment[];
	error?: string;
	/** What this key could not read, when the rest was. */
	notice?: string;
}

export type HostingStatusResponse =
	| {
			connected: false;
			error?: string;
			connectionId?: string;
			createdAt?: string;
		}
	| {
			connected: true;
			accounts: HostingAccountStatus[];
		};

export interface AdapterDatabase {
	name: string;
	sizeOnDisk?: number;
}

export interface AdapterTable {
	name: string;
	rowCount?: number;
	sizeBytes?: number;
	type?: string;
}

export interface DbStats {
	version?: string;
	uptime?: number;
	totalConnections?: number;
	memoryUsedBytes?: number;
	storageUsedBytes?: number;
	queryCount?: number;
	extra?: Record<string, unknown>;
}

export interface ConnectionTestResult {
	ok: boolean;
	latencyMs?: number;
	message?: string;
}
