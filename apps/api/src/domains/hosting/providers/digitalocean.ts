import { AppError } from '@servx/errors';
import type { HostingDeployment, HostingService } from '@servx/types';

import { mapWithConcurrency } from '../../exposure/discovery';
import { firstLine, optional, progressOf, request, time, VERSIONS, type HostingProvider } from './http';

// https://docs.digitalocean.com/reference/api

const PAGE = 100;
const MAX_PAGES = 5;

const get = (token: string, path: string, params: Record<string, unknown> = {}) =>
  request('DigitalOcean', { url: `https://api.digitalocean.com/v2${path}`, params, headers: { Authorization: `Bearer ${token}` } });

const post = (token: string, path: string, data: unknown) =>
  request('DigitalOcean', { method: 'POST', url: `https://api.digitalocean.com/v2${path}`, data, headers: { Authorization: `Bearer ${token}` } });

async function list(token: string, path: string, item: string): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await get(token, path, { per_page: PAGE, page });
    rows.push(...(data[item] ?? []));
    if (!data.links?.pages?.next) break;
  }
  return rows;
}

const PHASES: Record<string, string> = {
  PENDING_BUILD: 'QUEUED', BUILDING: 'BUILDING', PENDING_DEPLOY: 'BUILDING', DEPLOYING: 'BUILDING',
  ACTIVE: 'READY', SUPERSEDED: 'READY', ERROR: 'ERROR', CANCELED: 'CANCELED',
};
const DROPLETS: Record<string, string> = { new: 'deploying', active: 'running', off: 'stopped', archive: 'archived' };

function appState(app: any, deploys: any[]): string {
  if (app.in_progress_deployment || app.pending_deployment) return 'deploying';
  if (app.active_deployment) return 'live'; // stays online when a newer deployment fails
  return deploys[0]?.phase === 'ERROR' ? 'failed' : 'not deployed';
}

/** The reason sits on the innermost step that failed. */
function failure(steps: any[] = []): string | null {
  for (const step of steps) {
    const reason = failure(step.steps) ?? (step.status === 'ERROR' ? step.reason?.message : null);
    if (reason) return firstLine(reason);
  }
  return null;
}

async function readLog(token: string, path: string, type: string): Promise<string[]> {
  const { historic_urls: urls = [] } = await get(token, path, { type }).catch(optional) ?? {};
  // Signed links to plain text files: they must not get the key
  const parts = await Promise.all(urls.slice(0, 5).map((url: string) => request<string>('DigitalOcean', { url, responseType: 'text' }).catch(() => '')));
  return parts.join('\n').split('\n').map((line) => line.trimEnd()).filter(Boolean);
}

export const digitalocean: HostingProvider = {
  async overview(token) {
    const [account, apps, droplets] = await Promise.all([
      get(token, '/account').catch(optional),
      list(token, '/apps', 'apps').catch((err) => { optional(err); return err as Error; }),
      list(token, '/droplets', 'droplets').catch((err) => { optional(err); return err as Error; }),
    ]);
    if (apps instanceof Error && droplets instanceof Error) throw apps;

    const deployments: HostingDeployment[] = [];
    const appRows = apps instanceof Error ? [] : await mapWithConcurrency(apps, 8, async (app: any): Promise<HostingService> => {
      const deploys: any[] = (await get(token, `/apps/${app.id}/deployments`, { per_page: 5 }).catch(optional))?.deployments ?? [];
      const consoleUrl = `https://cloud.digitalocean.com/apps/${app.id}`;
      const name = app.spec?.name || app.id;
      deployments.push(
        ...deploys.map((d) => ({
          id: d.id,
          serviceId: app.id,
          name,
          url: null,
          consoleUrl: `${consoleUrl}/deployments/${d.id}`,
          state: PHASES[d.phase] ?? 'UNKNOWN',
          created: time(d.created_at),
          commit: firstLine(d.cause),
          branch: null,
          error: d.phase === 'ERROR' ? failure(d.progress?.steps) ?? 'The deployment failed' : null,
        }))
      );
      return {
        id: app.id, name, type: 'app', status: appState(app, deploys), url: app.live_url || app.default_ingress || null, consoleUrl, updatedAt: time(app.updated_at),
      };
    });

    const dropletRows = droplets instanceof Error ? [] : droplets.map((d: any): HostingService => ({
      id: String(d.id),
      name: d.name,
      type: `droplet · ${d.region?.slug ?? d.size_slug}`,
      status: DROPLETS[d.status] ?? 'unknown',
      url: null,
      consoleUrl: `https://cloud.digitalocean.com/droplets/${d.id}`,
      updatedAt: time(d.created_at),
    }));

    const unread = [apps instanceof Error && 'apps', droplets instanceof Error && 'droplets'].filter(Boolean).join(' and ');
    const email = account?.account?.email;
    return {
      user: email ? { username: email, name: account.account.name || account.account.team?.name || email, email } : null,
      services: [...appRows, ...dropletRows],
      deployments,
      ...(unread && { notice: `This key cannot read your ${unread}.` }),
    };
  },

  async serviceLogs(token, serviceId) {
    // Droplets have a number for an id, and keep their logs to themselves
    if (/^\d+$/.test(serviceId)) return ['[system] DigitalOcean does not offer the logs of a droplet. Read them on the server itself.'];
    const lines = await readLog(token, `/apps/${encodeURIComponent(serviceId)}/logs`, 'RUN');
    return lines.length ? lines.slice(-200) : ['[system] DigitalOcean has no archived logs of this app yet.'];
  },

  async buildLogs(token, deploymentId, serviceId) {
    const path = `/apps/${encodeURIComponent(serviceId)}/deployments/${encodeURIComponent(deploymentId)}/logs`;
    const [build, deploy] = await Promise.all([readLog(token, path, 'BUILD'), readLog(token, path, 'DEPLOY')]);
    return [...build, ...deploy].slice(-500);
  },

  // https://docs.digitalocean.com/products/app-platform/how-to/manage-deployments/
  rollback: {
    async versions(token, appId) {
      if (/^\d+$/.test(appId)) throw new AppError('A droplet is a whole server: DigitalOcean keeps no versions of it.', 422, 'NO_VERSIONS');
      const path = `/apps/${encodeURIComponent(appId)}`;
      const [{ app }, { deployments = [] }] = await Promise.all([get(token, path), get(token, `${path}/deployments`, { per_page: 50 })]);
      return {
        versions: (deployments as any[])
          .filter((d) => d.phase === 'ACTIVE' || d.phase === 'SUPERSEDED')
          .slice(0, VERSIONS)
          .map((d) => ({ id: d.id, created: time(d.created_at), commit: firstLine(d.cause), sha: null, online: d.id === app.active_deployment?.id })),
        deploying: !!(app.in_progress_deployment || app.pending_deployment),
        ...(app.pinned_deployment && { held: 'This app is held on one version at DigitalOcean, so nothing new goes online. End that there first ("Commit" or "Revert").' }),
        effects: [
          'DigitalOcean deploys that version again. The version online now stays until it is ready.',
          'The settings of the app come back with it, also its environment variables and sizes.',
          'The next push goes online as usual and replaces it.',
        ],
        consoleUrl: `https://cloud.digitalocean.com/apps/${appId}`,
      };
    },
    async start(token, appId, deploymentId) {
      const path = `/apps/${encodeURIComponent(appId)}/rollback`;
      // Not held on the old version afterwards: the repair has to be able to go online
      const body = { deployment_id: deploymentId, skip_pin: true };
      const check = await post(token, `${path}/validate`, body);
      if (check.valid === false) throw new AppError(`DigitalOcean cannot go back to this version: ${firstLine(check.error?.message) ?? 'it gave no reason'}.`, 422, 'ROLLBACK_REFUSED');
      return (await post(token, path, body)).deployment.id;
    },
    async progress(token, appId, _deploymentId, ref) {
      const { deployment } = await get(token, `/apps/${encodeURIComponent(appId)}/deployments/${encodeURIComponent(ref)}`);
      return progressOf(PHASES[deployment.phase] ?? 'UNKNOWN', failure(deployment.progress?.steps));
    },
  },
};
