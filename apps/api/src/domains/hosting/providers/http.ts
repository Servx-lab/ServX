import axios, { type AxiosRequestConfig } from 'axios';

import { AppError, isAppError } from '@servx/errors';
import type { HostingDeployment, HostingService, HostingUser, HostingVariables, HostingVersions, RollbackProgress } from '@servx/types';

export interface HostingOverview {
  user: HostingUser | null;
  services: HostingService[];
  deployments: HostingDeployment[];
  /** What this key could not read, when the rest was. */
  notice?: string;
}

/** One hosting company. The optional parts are what its API offers beyond the overview. */
export interface HostingProvider {
  overview(token: string): Promise<HostingOverview>;
  /** What the service itself wrote lately, oldest first. */
  serviceLogs?(token: string, serviceId: string): Promise<string[]>;
  /** What happened while this deployment was built and started, oldest first. */
  buildLogs?(token: string, deploymentId: string, serviceId: string): Promise<string[]>;
  /** `namesOnly` saves the requests that only serve the values. */
  variables?(token: string, serviceId: string, namesOnly?: boolean): Promise<HostingVariables>;
  /** Puts versions of a service online that worked before. */
  rollback?: {
    versions(token: string, serviceId: string): Promise<Omit<HostingVersions, 'label'>>;
    /** `newer`: the version was made after the one online now. The answer is what `progress` needs to follow it. */
    start(token: string, serviceId: string, versionId: string, newer: boolean): Promise<string>;
    progress(token: string, serviceId: string, versionId: string, ref: string): Promise<RollbackProgress>;
  };
}

/** Versions offered. Providers list more than they keep. */
export const VERSIONS = 10;

/** How far a deployment is that was started to bring a version back. */
export function progressOf(state: string, error?: string | null): RollbackProgress {
  if (state === 'READY') return { state: 'done' };
  if (state === 'ERROR') return { state: 'failed', error: error || 'The version did not start.' };
  if (state === 'CANCELED') return { state: 'failed', error: 'It was canceled.' };
  return { state: 'running' };
}

export const KEY_REFUSED = 'HOSTING_KEY_REFUSED';

const hostingError = (message: string, code = 'HOSTING_ERROR') => new AppError(message, 422, code);

/** A provider that refuses or fails is the answer to the user's request, not an incident on the ServX server. */
export function toHostingError(label: string, err: any): unknown {
  if (isAppError(err)) return err;
  if (!err?.isAxiosError) return err;
  const status: number | undefined = err.response?.status;
  const body = err.response?.data;
  const said = body?.error?.message ?? body?.errors?.[0]?.message ?? body?.message;
  if (status === 401 || body?.error?.invalidToken) {
    return hostingError(`${label} did not accept this API key. It may be mistyped, expired or deleted.`, KEY_REFUSED);
  }
  if (status === 403) return hostingError(`This ${label} key has no permission for this. Create one with access to the whole account.`);
  if (status === 404) return hostingError(`${label} does not have this any more, or this key cannot see it.`);
  if (status === 429) return hostingError(`${label} is limiting requests right now. Try again in a minute.`);
  if (!status || status >= 500) return hostingError(`${label} did not answer. Try again in a minute.`);
  return hostingError(`${label} answered: ${typeof said === 'string' ? said.slice(0, 300) : `HTTP ${status}`}`);
}

export async function request<T = any>(label: string, config: AxiosRequestConfig): Promise<T> {
  try {
    const { data } = await axios.request<T>({
      timeout: 10_000,
      maxContentLength: 20 * 1024 * 1024,
      paramsSerializer: { indexes: null }, // a=1&a=2, the way all of these APIs read lists
      ...config,
    });
    return data;
  } catch (err) {
    throw toHostingError(label, err);
  }
}

/** GraphQL reports a refused key as a 200 with an errors list. */
export async function graphql<T = any>(label: string, url: string, authorization: string, query: string, variables = {}): Promise<T> {
  const { data, errors } = await request(label, {
    method: 'POST', url, data: { query, variables }, headers: { Authorization: authorization },
  });
  const usable = data && Object.values(data).some((part) => part !== null);
  if (usable) return data;
  const said = String(errors?.[0]?.message ?? 'no data returned');
  if (/not authorized|unauthori[sz]ed|unauthenticated|authenticated|invalid token/i.test(said)) {
    throw hostingError(`${label} did not accept this API key. It may be mistyped, expired or deleted.`, KEY_REFUSED);
  }
  throw hostingError(`${label} answered: ${said.slice(0, 300)}`);
}

/** For parts the page can do without: only a refused key stops the rest. */
export const optional = (err: any): null => {
  if (err?.code === KEY_REFUSED) throw err;
  return null;
};

export const time = (value: unknown): number | undefined => {
  const at = typeof value === 'number' ? value : Date.parse(String(value ?? ''));
  return Number.isFinite(at) ? at : undefined;
};

export const firstLine = (text: unknown): string | null => (typeof text === 'string' && text.trim().split('\n')[0].slice(0, 200)) || null;

// eslint-disable-next-line no-control-regex
const COLOURS = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

export const logLine = (at: unknown, text: unknown): string => {
  const when = time(at);
  return `${when ? `[${new Date(when).toISOString()}] ` : ''}${String(text ?? '').replace(COLOURS, '').trimEnd()}`;
};
