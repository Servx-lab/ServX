/** How GET /connections names a provider → its key in addresses and requests (HOSTING_PROVIDERS in @servx/config). */
const HOSTING_KEYS: Record<string, string> = {
  vercel: 'vercel',
  render: 'render',
  railway: 'railway',
  digitalocean: 'digitalocean',
  'fly.io': 'fly',
};

export const hostingKey = (provider?: string): string | undefined => HOSTING_KEYS[(provider ?? '').trim().toLowerCase()];

/** Connections come in one list: hosting accounts and databases. */
export const isHostingProvider = (provider?: string) => hostingKey(provider) !== undefined;
