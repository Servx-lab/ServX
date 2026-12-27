import type { HostingDeployment, HostingEnvVariable, HostingService } from '@servx/types';

import { mapWithConcurrency } from '../../exposure/discovery';
import { firstLine, logLine, optional, request, time, VERSIONS, type HostingProvider } from './http';

// https://vercel.com/docs/rest-api

const MAX_PAGES = 5;

const get = (token: string, path: string, params: Record<string, unknown> = {}) =>
  request('Vercel', { url: `https://api.vercel.com${path}`, params, headers: { Authorization: `Bearer ${token}` } });

const post = (token: string, path: string, params: Record<string, unknown>) =>
  request('Vercel', { method: 'POST', url: `https://api.vercel.com${path}`, params, headers: { Authorization: `Bearer ${token}` } });

interface Scope {
  teamId?: string;
  slug?: string;
  name?: string;
  plan?: string;
}

/** Vercel answers for one team at a time. Without a team it answers for the user's default one, or their personal account. */
async function getScopes(token: string): Promise<{ user: any; scopes: Scope[] }> {
  const [account, answer] = await Promise.all([
    get(token, '/v2/user').catch(optional),
    get(token, '/v2/teams', { limit: 100 }).catch(optional), // a key made for one team may not list them
  ]);
  const teams: Scope[] = (answer?.teams ?? []).map((t: any) => ({ teamId: t.id, slug: t.slug, name: t.name ?? t.slug, plan: t.billing?.plan }));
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

/** A project, with the last change of its version by hand, and the team it belongs to. */
const readProject = (token: string, projectId: string) =>
  fromItsTeam(token, async ({ teamId }) => ({
    teamId,
    project: await get(token, `/v9/projects/${encodeURIComponent(projectId)}`, { teamId, rollbackInfo: true }),
  }));

/** The deployment visitors get: the one the address leads to. */
async function onlineNow(token: string, project: any, teamId?: string): Promise<string | undefined> {
  // "name-git-branch-…" follows its branch and not what is online
  const names: string[] = (project.targets?.production?.alias ?? []).filter((name: string) => !name.includes('-git-'));
  const host = names.find((name) => !name.endsWith('.vercel.app')) ?? names[0];
  const answer = host && (await get(token, `/v13/deployments/${encodeURIComponent(host)}`, { teamId }).catch(optional));
  return answer?.id ?? project.targets?.production?.id;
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
          ...(p.customEnvironments?.length && { environments: p.customEnvironments.map((e: any) => ({ id: e.id, name: e.slug })) }),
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

  // https://vercel.com/docs/environment-variables/shared-environment-variables
  async variables(token, projectId, namesOnly) {
    const path = `/projects/${encodeURIComponent(projectId)}`;
    const { rows, teamId, plan } = await fromItsTeam(token, async ({ teamId, plan }) => {
      const data = await get(token, `/v10${path}/env`, { teamId });
      return { rows: (Array.isArray(data) ? data : data.envs ?? []) as any[], teamId, plan };
    });
    // Teams on the free plan have no shared variables, and an account without a team neither
    const [project, shared] = await Promise.all([
      get(token, `/v9${path}`, { teamId }).catch(optional),
      teamId && plan !== 'hobby' ? get(token, '/v1/env', { projectId, teamId }).catch(optional) : { data: [] },
    ]);
    const custom: { id: string; slug: string }[] = project?.customEnvironments ?? [];
    const nameOf = (target: string) => custom.find((e) => e.id === target)?.slug ?? target;

    const read = async (row: any, one: string, from?: string): Promise<HostingEnvVariable> => {
      const targets: string[] = [...[row.target ?? []].flat(), ...(row.applyToAllCustomEnvironments ? custom.map((e) => e.id) : row.customEnvironmentIds ?? [])];
      const base = {
        key: row.key,
        id: row.id,
        target: [...targets.map(nameOf), row.gitBranch].filter(Boolean).join(', ') || undefined,
        targets,
        ...(row.gitBranch && { branch: row.gitBranch }),
        ...(from && { from }),
      };
      if (row.type === 'sensitive') return { ...base, value: '', hidden: 'Marked as sensitive: Vercel never shows it again.' };
      if (row.type !== 'encrypted' && row.type !== 'secret') return { ...base, value: row.value ?? '' };
      if (namesOnly) return { ...base, value: '', hidden: 'Not read.' };
      // The list holds these values encrypted; each one has to be read by itself
      const answer = await get(token, one, { teamId }).catch(optional);
      if (typeof answer?.value !== 'string' || answer.decrypted === false) return { ...base, value: '', hidden: 'Vercel did not reveal this value to this key.' };
      return { ...base, value: answer.value };
    };

    // The project's own come first: they win over shared ones of the same name
    const jobs = [
      ...rows.map((row) => () => read(row, `/v1${path}/env/${encodeURIComponent(row.id)}`)),
      ...(shared?.data ?? []).map((row: any) => () => read(row, `/v1/env/${encodeURIComponent(row.id)}`, 'shared by the team')),
    ];
    return {
      variables: await mapWithConcurrency(jobs, 8, (job) => job()),
      ...((!shared || shared.pagination?.next) && { notice: 'Not all variables that this Vercel team shares between projects could be read. Some may be missing here.' }),
    };
  },

  // https://vercel.com/docs/instant-rollback
  rollback: {
    async versions(token, projectId) {
      const { project, teamId } = await readProject(token, projectId);
      const [online, answer] = await Promise.all([
        onlineNow(token, project, teamId),
        get(token, '/v7/deployments', { projectId, teamId, target: 'production', limit: 50 }),
      ]);
      const deploys: any[] = (answer.deployments ?? []).map((d: any) => ({ ...d, id: d.uid ?? d.id, state: d.readyState ?? d.state, at: time(d.created ?? d.createdAt) ?? 0 }));
      const current = deploys.find((d) => d.id === online);
      const last = project.lastAliasRequest;
      return {
        versions: deploys
          .filter((d) => d.state === 'READY')
          .slice(0, VERSIONS)
          .map((d) => ({
            id: d.id,
            created: d.at,
            commit: firstLine(fromGit(d.meta, 'Message')),
            sha: d.meta?.githubCommitSha ?? null,
            url: d.url ? `https://${d.url}` : null,
            online: d.id === online,
            // Newer ones are put online another way, which has no such limit
            ...(d.id !== online && d.isRollbackCandidate === false && !(current && d.at > current.at) && { refused: 'Vercel does not offer this one. On its free plan, only the version right before can come back.' }),
          })),
        deploying: deploys.some((d) => ['BUILDING', 'INITIALIZING', 'QUEUED'].includes(d.state)),
        ...(last?.type === 'rollback' && last.jobStatus === 'succeeded' && last.toDeploymentId === online && {
          held: 'After going back, Vercel keeps new deployments offline. Put a newer version online here, and the next ones go online by themselves again.',
        }),
        effects: [
          'Visitors get that version within seconds. Nothing is built.',
          'It runs with the environment variables it was built with.',
          'After going back, Vercel keeps new deployments offline until you put a newer version online here.',
        ],
        consoleUrl: null,
      };
    },
    async start(token, projectId, deploymentId, newer) {
      const { teamId } = await readProject(token, projectId);
      const [project, id] = [projectId, deploymentId].map(encodeURIComponent);
      await post(token, newer ? `/v10/projects/${project}/promote/${id}` : `/v1/projects/${project}/rollback/${id}`, { teamId });
      return deploymentId;
    },
    async progress(token, projectId, deploymentId) {
      const { lastAliasRequest: last } = (await readProject(token, projectId)).project;
      if (last?.toDeploymentId !== deploymentId) return { state: 'running' };
      if (last.jobStatus === 'succeeded') return { state: 'done' };
      if (last.jobStatus === 'failed' || last.jobStatus === 'skipped') return { state: 'failed', error: 'Vercel could not move all addresses to this version.' };
      return { state: 'running' };
    },
  },
};
