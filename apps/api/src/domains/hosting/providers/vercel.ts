import type { HostingDeployment, HostingEnvVariable, HostingService } from '@servx/types';

import { mapWithConcurrency } from '../../exposure/discovery';
import { firstLine, logLine, optional, request, time, type HostingProvider } from './http';

// https://vercel.com/docs/rest-api

const MAX_PAGES = 5;

const get = (token: string, path: string, params: Record<string, unknown> = {}) =>
  request('Vercel', { url: `https://api.vercel.com${path}`, params, headers: { Authorization: `Bearer ${token}` } });

interface Scope {
  teamId?: string;
  slug?: string;
  name?: string;
}

/** Vercel answers for one team at a time. Without a team it answers for the user's default one, or their personal account. */
async function getScopes(token: string): Promise<{ user: any; scopes: Scope[] }> {
  const [account, answer] = await Promise.all([
    get(token, '/v2/user').catch(optional),
    get(token, '/v2/teams', { limit: 100 }).catch(optional), // a key made for one team may not list them
  ]);
  const teams: Scope[] = (answer?.teams ?? []).map((t: any) => ({ teamId: t.id, slug: t.slug, name: t.name ?? t.slug }));
  return { user: account?.user ?? null, scopes: [...teams, { slug: account?.user?.username }] };
}

/** Reads something that belongs to one of the teams, from the one that has it. */
async function fromItsTeam<T>(token: string, read: (scope: Scope) => Promise<T>): Promise<T> {
  const { scopes } = await getScopes(token);
  const answers = await Promise.allSettled(scopes.map(read));
  const found = answers.find((a): a is PromiseFulfilledResult<Awaited<T>> => a.status === 'fulfilled');
  if (!found) throw (answers[answers.length - 1] as PromiseRejectedResult).reason;
  return found.value;
}

async function getProjects(token: string, teamId?: string): Promise<any[]> {
  const projects: any[] = [];
  let from: unknown;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await get(token, '/v10/projects', { limit: 100, teamId, from });
    // Pages overlap by one project; the caller keeps each id once
    const rows = data.projects ?? [];
    projects.push(...rows);
    from = data.pagination?.next;
    if (!from || rows.length < 100) break;
  }
  return projects;
}

const STATES: Record<string, string> = {
  READY: 'live', ERROR: 'failed', BUILDING: 'deploying', INITIALIZING: 'deploying', QUEUED: 'deploying', CANCELED: 'canceled', BLOCKED: 'blocked',
};

function projectState(p: any): string {
  if (p.paused) return 'paused';
  const production = p.targets?.production?.readyState;
  if (production) return STATES[production] ?? 'unknown';
  const latest = p.latestDeployments?.[0]?.readyState;
  if (!latest) return 'not deployed';
  return latest === 'READY' ? 'preview only' : STATES[latest] ?? 'unknown';
}

/** The user's own domain before the generated one. */
function projectUrl(p: any): string | null {
  const names: string[] = (p.targets?.production?.alias ?? p.alias ?? []).map((a: any) => (typeof a === 'string' ? a : a?.domain)).filter(Boolean);
  const name = names.find((n) => !n.endsWith('.vercel.app')) ?? names[0];
  return name ? `https://${name}` : null;
}

const fromGit = (meta: any, what: string) => meta?.[`githubCommit${what}`] ?? meta?.[`gitlabCommit${what}`] ?? meta?.[`bitbucketCommit${what}`];

export const vercel: HostingProvider = {
  async overview(token) {
    const { user, scopes } = await getScopes(token);
    const services = new Map<string, HostingService>();
    const deployments = new Map<string, HostingDeployment>();

    const answers = await mapWithConcurrency(scopes, 4, async (scope) => {
      try {
        const [projects, latest] = await Promise.all([
          getProjects(token, scope.teamId),
          get(token, '/v7/deployments', { limit: 30, teamId: scope.teamId }).catch(optional),
        ]);
        return { scope, projects, deploys: (latest?.deployments ?? []) as any[] };
      } catch (error) {
        return { scope, error };
      }
    });
    if (answers.every((a) => a.error)) throw answers[answers.length - 1].error;

    // Teams come first: the default scope repeats one of them, without its name
    for (const { scope, projects = [], deploys = [] } of answers) {
      for (const p of projects) {
        if (services.has(p.id)) continue;
        services.set(p.id, {
          id: p.id,
          name: p.name,
          type: p.framework || 'project',
          status: projectState(p),
          url: projectUrl(p),
          consoleUrl: scope.slug ? `https://vercel.com/${scope.slug}/${p.name}` : 'https://vercel.com/dashboard',
          updatedAt: time(p.updatedAt),
        });
      }
      for (const d of deploys) {
        const id = d.uid ?? d.id;
        const state = d.readyState ?? d.state;
        if (deployments.has(id)) continue;
        deployments.set(id, {
          id,
          serviceId: d.projectId,
          name: d.name,
          url: d.url && state === 'READY' ? `https://${d.url}` : null,
          consoleUrl: d.inspectorUrl ?? null,
          state: state === 'INITIALIZING' ? 'BUILDING' : state,
          created: time(d.created ?? d.createdAt),
          commit: firstLine(fromGit(d.meta, 'Message')),
          branch: fromGit(d.meta, 'Ref') ?? null,
          repo: d.meta?.githubCommitRepo ? `${d.meta.githubCommitOrg}/${d.meta.githubCommitRepo}` : null,
          sha: d.meta?.githubCommitSha ?? null,
          production: d.target === 'production',
          error: state === 'ERROR' ? firstLine(d.errorMessage) ?? 'The deployment failed' : null,
        });
      }
    }

    const unread = answers.filter((a) => a.error && a.scope.teamId).map((a) => a.scope.name);
    return {
      user: user && { username: user.username, name: user.name ?? user.username, email: user.email, avatar: user.avatar ?? undefined },
      services: [...services.values()],
      deployments: [...deployments.values()],
      ...(unread.length && { notice: `This key cannot read these teams: ${unread.join(', ')}.` }),
    };
  },

  async buildLogs(token, deploymentId) {
    const events: any[] = await fromItsTeam(token, ({ teamId }) =>
      get(token, `/v3/deployments/${encodeURIComponent(deploymentId)}/events`, { builds: 1, limit: 500, direction: 'backward', teamId })
    );
    return (Array.isArray(events) ? events : [])
      .map((e) => ({ at: time(e.created ?? e.payload?.date) ?? 0, text: e.text ?? e.payload?.text }))
      .filter((e) => e.text)
      .sort((a, b) => a.at - b.at)
      .map((e) => logLine(e.at, e.text));
  },

  async variables(token, projectId) {
    const path = `/projects/${encodeURIComponent(projectId)}/env`;
    const { rows, teamId } = await fromItsTeam(token, async (scope) => {
      const data = await get(token, `/v10${path}`, { teamId: scope.teamId });
      return { rows: (Array.isArray(data) ? data : data.envs ?? []) as any[], teamId: scope.teamId };
    });

    return mapWithConcurrency(rows, 8, async (row): Promise<HostingEnvVariable> => {
      const target = [...[row.target ?? []].flat(), row.gitBranch].filter(Boolean).join(', ') || undefined;
      const base = { key: row.key, target };
      if (row.type === 'sensitive') return { ...base, value: '', hidden: 'Marked as sensitive: Vercel never shows it again.' };
      if (row.type !== 'encrypted' && row.type !== 'secret') return { ...base, value: row.value ?? '' };
      // The list holds these values encrypted; each one has to be read by itself
      const one = await get(token, `/v1${path}/${encodeURIComponent(row.id)}`, { teamId }).catch(optional);
      if (typeof one?.value !== 'string' || one.decrypted === false) return { ...base, value: '', hidden: 'Vercel did not reveal this value to this key.' };
      return { ...base, value: one.value };
    });
  },
};
