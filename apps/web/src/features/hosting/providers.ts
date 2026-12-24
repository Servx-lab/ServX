const HOSTING_PROVIDERS = new Set(['vercel', 'render', 'railway', 'digitalocean', 'fly', 'flyio', 'fly.io', 'aws', 'coolify']);

/** Connections come in one list: hosting accounts and databases. */
export const isHostingProvider = (provider?: string) => HOSTING_PROVIDERS.has((provider ?? '').trim().toLowerCase());
