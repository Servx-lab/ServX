import type { HostingDeployment, HostingService } from '@servx/types';

import { mapWithConcurrency } from '../../exposure/discovery';
import { firstLine, logLine, optional, progressOf, request, time, VERSIONS, type HostingProvider } from './http';

// https://api-docs.render.com/reference

const PAGE = 100;
const MAX_PAGES = 5;
const DAY = 24 * 60 * 60 * 1000;

const get = (token: string, path: string, params: Record<string, unknown> = {}) =>
  request('Render', { url: `https://api.render.com/v1${path}`, params, headers: { Authorization: `Bearer ${token}` } });

const post = (token: string, path: string, data: unknown) =>
  request('Render', { method: 'POST', url: `https://api.render.com/v1${path}`, data, headers: { Authorization: `Bearer ${token}` } });

/** Every list answers `[{ <item>, cursor }]`; the last cursor asks for the next page. */
async function list(token: string, path: string, item: string): Promise<any[]> {
  const rows: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data: any[] = await get(token, path, { limit: PAGE, cursor });
    rows.push(...data.map((row) => row[item]));
    cursor = data[data.length - 1]?.cursor;
    if (data.length < PAGE || !cursor) break;
  }
  return rows;
}

const githubRepo = (url?: string) => /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url ?? '')?.[1] ?? null;

const FAILURES: Record<string, string> = {
  build_failed: 'The build failed',
  update_failed: 'The new version did not start',
  pre_deploy_failed: 'The pre-deploy command failed',
};

export function deployState(status = ''): string {
  if (FAILURES[status]) return 'ERROR';
  if (status.endsWith('_in_progress')) return 'BUILDING';
  if (status === 'live' || status === 'deactivated') return 'READY'; // deactivated: it worked, and a newer one took over
  if (status === 'created' || status === 'queued') return 'QUEUED';
  return status.toUpperCase() || 'UNKNOWN';
}

/** After a failed deploy, Render keeps the version before it online. */
async function serviceState(token: string, service: any, deploys: any[]): Promise<string> {
  if (service.suspended === 'suspended') return 'suspended';
  if (!deploys.length) return 'not deployed';
  const latest = deployState(deploys[0].status);
  if (latest === 'BUILDING' || latest === 'QUEUED') return 'deploying';
  if (deploys.some((d) => d.status === 'live')) return 'live';
  const live = await get(token, `/services/${service.id}/deploys`, { status: 'live', limit: 1 }).catch(optional);
  if (live?.length) return 'live';
  return latest === 'ERROR' ? 'failed' : latest === 'CANCELED' ? 'not deployed' : 'unknown';
}

export const render: HostingProvider = {
  async overview(token) {
    const [services, owners] = await Promise.all([list(token, '/services', 'service'), get(token, '/owners', { limit: PAGE }).catch(optional)]);
    const deployments: HostingDeployment[] = [];

    const rows = await mapWithConcurrency(services, 8, async (s: any): Promise<HostingService> => {
      const answer: any[] | null = await get(token, `/services/${s.id}/deploys`, { limit: 5 }).catch(optional);
      const deploys = (answer ?? []).map((row) => row.deploy);
      deployments.push(
        ...deploys.map((d) => ({
          id: d.id,
          serviceId: s.id,
          name: s.name,
          url: null,
          consoleUrl: s.dashboardUrl ? `${s.dashboardUrl}/deploys/${d.id}` : null,
          state: deployState(d.status),
          created: time(d.createdAt),
          commit: firstLine(d.commit?.message),
          branch: s.branch ?? null,
          repo: githubRepo(s.repo),
          sha: d.commit?.id ?? null,
          production: true,
          error: FAILURES[d.status] ?? null,
          rollback: d.trigger === 'rollback',
        }))
      );
      return {
        id: s.id,
        name: s.name,
        type: String(s.type ?? 'service').replace(/_/g, ' '),
        status: answer || s.suspended === 'suspended' ? await serviceState(token, s, deploys) : 'unknown',
        url: s.serviceDetails?.url || null,
        consoleUrl: s.dashboardUrl ?? null,
        updatedAt: time(s.updatedAt),
      };
    });

    const names = (owners ?? []).map((o: any) => o.owner);
    const user = names.length ? { username: names[0].name, name: names.map((o: any) => o.name).join(', '), email: names[0].email } : null;
    return { user, services: rows, deployments };
  },

  async serviceLogs(token, serviceId) {
    const service = await get(token, `/services/${encodeURIComponent(serviceId)}`);
    if (service.type === 'static_site') return ['[system] Static sites do not write runtime logs.'];
    const { logs = [] } = await get(token, '/logs', {
      ownerId: service.ownerId,
      resource: serviceId,
      limit: PAGE,
      startTime: new Date(Date.now() - 7 * DAY).toISOString(),
    });
    if (!logs.length) return ['[system] No logs from this service in the last 7 days.'];
    return logs.map((entry: any) => logLine(entry.timestamp, entry.message)).reverse();
  },

  async buildLogs(token, deploymentId, serviceId) {
    const path = `/services/${encodeURIComponent(serviceId)}`;
    const [service, deploy] = await Promise.all([get(token, path), get(token, `${path}/deploys/${encodeURIComponent(deploymentId)}`)]);
    const lines: string[] = [];
    let range: Record<string, unknown> = {
      startTime: deploy.createdAt,
      endTime: new Date((time(deploy.finishedAt) ?? Date.now()) + 60_000).toISOString(),
    };
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = await get(token, '/logs', {
        ownerId: service.ownerId,
        resource: serviceId,
        // A version that builds but does not start says why in its own output
        type: deploy.status === 'update_failed' ? ['build', 'app'] : 'build',
        limit: PAGE,
        direction: 'backward',
        ...range,
      });
      lines.push(...(answer.logs ?? []).map((entry: any) => logLine(entry.timestamp, entry.message)));
      if (!answer.hasMore || !answer.nextStartTime) break;
      range = { startTime: answer.nextStartTime, endTime: answer.nextEndTime };
    }
    return lines.reverse();
  },

  // https://render.com/docs/configure-environment-variables#environment-groups
  async variables(token, serviceId) {
    const [own, all] = await Promise.all([
      list(token, `/services/${encodeURIComponent(serviceId)}/env-vars`, 'envVar'),
      list(token, '/env-groups', 'envGroup').catch(optional),
    ]);
    const linked = (all ?? [])
      .filter((group) => group.serviceLinks?.some((link: any) => link.id === serviceId))
      .sort((a, b) => (time(b.createdAt) ?? 0) - (time(a.createdAt) ?? 0));
    const groups = await mapWithConcurrency(linked, 4, (group) => get(token, `/env-groups/${encodeURIComponent(group.id)}`).catch(optional));
    return {
      // The service's own win over those of a group, and the newest group over older ones
      variables: [
        ...own.map((row) => ({ key: row.key, value: row.value ?? '' })),
        ...groups.flatMap((group, i) => (group?.envVars ?? []).map((row: any) => ({ key: row.key, value: row.value ?? '', from: `from the group ${linked[i].name}` }))),
      ],
      ...((!all || groups.some((group) => !group?.envVars)) && { notice: 'Not all environment groups of this service could be read. Some variables may be missing here.' }),
    };
  },

  // https://render.com/docs/rollbacks
  rollback: {
    async versions(token, serviceId) {
      const path = `/services/${encodeURIComponent(serviceId)}`;
      const [service, rows] = await Promise.all([get(token, path), get(token, `${path}/deploys`, { limit: PAGE })]);
      const deploys: any[] = rows.map((row: any) => row.deploy);
      return {
        versions: deploys
          .filter((d) => d.status === 'live' || d.status === 'deactivated')
          .slice(0, VERSIONS)
          .map((d) => ({ id: d.id, created: time(d.createdAt), commit: firstLine(d.commit?.message) ?? d.image?.ref ?? null, sha: d.commit?.id ?? null, online: d.status === 'live' })),
        deploying: deploys.some((d) => ['BUILDING', 'QUEUED'].includes(deployState(d.status))),
        // Render's own pages disagree on whether a rollback switches this off, so the setting is read
        ...(service.autoDeploy === 'no' && { held: 'Automatic deployments of this service are switched off at Render. A new commit goes online only when you deploy it there or switch them on again.' }),
        effects: [
          'Render starts the finished build of that version again. This usually takes one or two minutes, and the version online now stays until then.',
          'Its environment variables come back with it, until the next normal deployment.',
          'Render keeps only the latest builds (5 on the free plan) and refuses older ones.',
        ],
        consoleUrl: service.dashboardUrl ?? null,
      };
    },
    start: async (token, serviceId, deployId) => (await post(token, `/services/${encodeURIComponent(serviceId)}/rollback`, { deployId })).id,
    async progress(token, serviceId, _deployId, ref) {
      const { status } = await get(token, `/services/${encodeURIComponent(serviceId)}/deploys/${encodeURIComponent(ref)}`);
      return progressOf(deployState(status), FAILURES[status]);
    },
  },
};
