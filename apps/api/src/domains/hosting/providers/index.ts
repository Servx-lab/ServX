import type { HostingProvider } from './http';
import { digitalocean } from './digitalocean';
import { fly } from './fly';
import { railway } from './railway';
import { render } from './render';
import { vercel } from './vercel';

/** The keys are those of HOSTING_PROVIDERS in @servx/config. */
export const PROVIDERS: Record<string, HostingProvider> = { vercel, render, railway, digitalocean, fly };

export { toHostingError, type HostingOverview, type HostingProvider } from './http';
