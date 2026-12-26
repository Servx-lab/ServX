export interface HostingProviderInfo {
	dbName: string;
	label: string;
}

export const HOSTING_PROVIDERS: Record<string, HostingProviderInfo> = {
	vercel: { dbName: 'Vercel', label: 'Vercel' },
	render: { dbName: 'Render', label: 'Render' },
	railway: { dbName: 'Railway', label: 'Railway' },
	digitalocean: { dbName: 'DigitalOcean', label: 'DigitalOcean' },
	fly: { dbName: 'Fly.io', label: 'Fly.io' },
};

export type HostingProviderKey = keyof typeof HOSTING_PROVIDERS;

/**
 * Reverse lookup from a stored dbName (e.g. "Vercel") back to its
 * HostingProviderKey (e.g. "vercel"). Built once at module load instead of
 * repeating `Object.keys(HOSTING_PROVIDERS).find(...)` on every request.
 */
export const HOSTING_DB_NAME_TO_KEY: Record<string, HostingProviderKey> = Object.fromEntries(
	(Object.keys(HOSTING_PROVIDERS) as HostingProviderKey[]).map((key) => [HOSTING_PROVIDERS[key].dbName, key])
);

export const DB_PROVIDERS = [
	'Vercel',
	'Render',
	'DigitalOcean',
	'Railway',
	'Fly.io',
	'AWS',
	'Firebase',
	'MongoDB',
	'Supabase',
	'MySQL',
	'PostgreSQL',
	'AWS RDS',
	'Oracle',
	'Redis',
	'MariaDB',
] as const;

/** Where the public ServX website is. */
export const PUBLIC_SITE = 'https://servx.vercel.app';

/**
 * The website that links in messages and redirects lead to. FRONTEND_URL can list several addresses for CORS,
 * local ones among them; a link to localhost is of use to nobody when the server runs in the cloud.
 */
export function frontendUrl(env: Record<string, string | undefined> = process.env): string {
	const listed = (env.FRONTEND_URL ?? '').split(',').map((url) => url.trim().replace(/\/+$/, '')).filter(Boolean);
	const reachable = listed.find((url) => !/^https?:\/\/(localhost|127\.|\[::1\])/i.test(url));
	// Render sets RENDER on every server it runs
	return reachable ?? (env.RENDER ? PUBLIC_SITE : listed[0] ?? 'http://localhost:5173');
}

export const FRONTEND_URL = frontendUrl();
