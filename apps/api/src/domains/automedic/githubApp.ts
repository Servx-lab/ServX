import crypto from 'crypto';
import axios from 'axios';
import jwt from 'jsonwebtoken';

import { publicApiUrl } from '../../utils/publicUrl';

/**
 * What the ServX app on GitHub must be allowed to read, and why.
 * https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
 */
export const NEEDED = [
  { key: 'metadata', name: 'Metadata', why: 'list your repositories' },
  { key: 'contents', name: 'Contents', why: 'find the file and commit behind a failure' },
  { key: 'actions', name: 'Actions', why: 'see failed pipelines and read their logs' },
  { key: 'deployments', name: 'Deployments', why: 'see failed deployments' },
  { key: 'pull_requests', name: 'Pull requests', why: 'name the branch of a failed preview' },
  { key: 'checks', name: 'Checks', why: 'read notes on lines of code when a log is kept back' },
] as const;

/** GitHub sends these to say that something may have failed. */
export const NEEDED_EVENTS = ['workflow_run', 'deployment_status'];

export const missingPermissions = (granted: Record<string, string> = {}) => NEEDED.filter(({ key }) => !granted[key]);

/** Signs what GitHub sends. Made from a secret the server has anyway, so there is nothing more to set up. */
export function webhookSecret(): string | null {
  if (process.env.GITHUB_WEBHOOK_SECRET) return process.env.GITHUB_WEBHOOK_SECRET;
  const key = process.env.ENCRYPTION_KEY;
  return key ? crypto.createHmac('sha256', key).update('github-app-webhook').digest('hex') : null;
}

export interface AppStatus {
  name?: string;
  missing: string[];
  missingEvents: string[];
  /** GitHub tells ServX about failures at once. */
  instant: boolean;
  problem?: string;
}

let status: AppStatus | null = null;
export const getAppStatus = () => status;

function appToken(): string | null {
  const id = process.env.GITHUB_APP_ID?.trim();
  // Hosts keep a key on one line, with \n written out, or as base64
  let key = process.env.GITHUB_APP_PRIVATE_KEY?.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
  if (key && !key.includes('-----BEGIN')) key = Buffer.from(key, 'base64').toString('utf8');
  if (!id || !key?.includes('PRIVATE KEY')) return null;
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({ iat: now - 60, exp: now + 540, iss: id }, key, { algorithm: 'RS256' });
}

/** Reads what the app may do, and asks GitHub to report failures to this server. Runs at every start. */
export async function setUpGithubApp(): Promise<AppStatus> {
  const problem = (text: string): AppStatus => (status = { ...(status ?? { missing: [], missingEvents: [] }), instant: false, problem: text });
  try {
    const token = appToken();
    if (!token) return problem('GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY is not set on the server.');
    const call = (method: string, path: string, data?: unknown) =>
      axios.request({ method, url: `https://api.github.com${path}`, data, timeout: 10_000, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });

    const { data: app } = await call('get', '/app');
    status = {
      name: app.name,
      missing: missingPermissions(app.permissions).map((p) => p.name),
      missingEvents: NEEDED_EVENTS.filter((event) => !app.events?.includes(event)),
      instant: false,
    };

    const base = publicApiUrl();
    const secret = webhookSecret();
    if (!base || !secret) return problem('This server has no public address for GitHub to report to.');
    const url = `${base}/api/webhooks/github`;
    const { data: hook } = await call('get', '/app/hook/config');
    // Another address means that someone uses the reports for something else
    if (hook?.url && hook.url !== url && !hook.url.startsWith(base)) return problem('The app on GitHub reports to another address.');
    await call('patch', '/app/hook/config', { url, secret, content_type: 'json' });
    status.instant = status.missingEvents.length === 0;
    return status;
  } catch (err: any) {
    return problem(`GitHub answered ${err.response?.status ?? err.message}${err.response?.data?.message ? `: ${err.response.data.message}` : ''}.`);
  } finally {
    const { name = 'unknown', missing = [], missingEvents = [], instant, problem: text } = status ?? ({} as AppStatus);
    console.log(`[Auto-Medic] GitHub app "${name}": missing permissions: ${missing.join(', ') || 'none'}; missing events: ${missingEvents.join(', ') || 'none'}; instant reports: ${instant ? 'on' : 'off'}${text ? ` (${text})` : ''}`);
  }
}
