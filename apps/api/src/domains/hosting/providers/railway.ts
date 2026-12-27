import type { HostingService } from '@servx/types';

import { firstLine, graphql, KEY_REFUSED, logLine, optional, progressOf, time, VERSIONS, type HostingProvider } from './http';

// https://docs.railway.com/integrations/api. Free accounts get 100 requests an hour, so few and larger ones.

const MAX_PAGES = 5;
const ask = (token: string, query: string, variables = {}) =>
  graphql('Railway', 'https://backboard.railway.com/graphql/v2', `Bearer ${token}`, query, variables);

export const queries = {
  me: `query { me { name email avatar workspaces { id name } } }`,
  workspaces: `query { apiToken { workspaces { id name } } }`,
  projects: `query ($workspaceId: String, $after: String) {
    projects(workspaceId: $workspaceId, first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges { node { id name environments { edges { node { id name isEphemeral serviceInstances { edges { node {
        serviceId serviceName updatedAt
        domains { customDomains { domain } serviceDomains { domain } }
        activeDeployments { status }
        latestDeployment { status }
      } } } } } } } }
    }
  }`,
  /** The latest deployments of several projects in one request. */
  deployments: (count: number) => `query (${Array.from({ length: count }, (_, i) => `$p${i}: String!`).join(', ')}) {
    ${Array.from({ length: count }, (_, i) => `p${i}: deployments(first: 10, input: { projectId: $p${i} }) {
      edges { node { id status createdAt staticUrl serviceId environmentId projectId meta } }
    }`).join('\n')}
  }`,
  latest: `query ($input: DeploymentListInput!) { deployments(first: 1, input: $input) { edges { node { id } } } }`,
  serviceLogs: `query ($id: String!) { lines: deploymentLogs(deploymentId: $id, limit: 100) { timestamp message } }`,
  buildLogs: `query ($id: String!) { lines: buildLogs(deploymentId: $id, limit: 500) { timestamp message } }`,
  versions: `query ($input: DeploymentListInput!, $first: Int!) {
    deployments(first: $first, input: $input) { edges { node { id status createdAt staticUrl canRollback meta } } }
  }`,
  rollback: `mutation ($id: String!) { deploymentRollback(id: $id) }`,
  variables: `query ($projectId: String!, $environmentId: String!, $serviceId: String!) {
    variables(projectId: $projectId, environmentId: $environmentId, serviceId: $serviceId)
  }`,
  /** What the user has set, by name. Sealed ones are not among the values. */
  names: `query ($projectId: String!, $environmentId: String!) {
    environment(id: $environmentId, projectId: $projectId) {
      variables(first: 500) { pageInfo { hasNextPage } edges { node { name isSealed serviceId } } }
    }
  }`,
};

const nodes = (connection: any): any[] => (connection?.edges ?? []).map((e: any) => e.node);

const SERVICE_STATES: Record<string, string> = {
  SUCCESS: 'live', SLEEPING: 'sleeping', CRASHED: 'crashed', FAILED: 'failed', NEEDS_APPROVAL: 'needs approval',
  BUILDING: 'deploying', DEPLOYING: 'deploying', INITIALIZING: 'deploying', QUEUED: 'deploying', WAITING: 'deploying',
  REMOVED: 'stopped', REMOVING: 'stopped', SKIPPED: 'stopped',
};
const DEPLOY_STATES: Record<string, string> = {
  SUCCESS: 'READY', SLEEPING: 'READY', REMOVED: 'READY', REMOVING: 'READY', CRASHED: 'ERROR', FAILED: 'ERROR',
  BUILDING: 'BUILDING', DEPLOYING: 'BUILDING', INITIALIZING: 'BUILDING', QUEUED: 'QUEUED', WAITING: 'QUEUED', NEEDS_APPROVAL: 'QUEUED',
  SKIPPED: 'CANCELED',
};

/** A service runs once per environment, and every later request needs all three ids. */
const serviceKey = (projectId: string, environmentId: string, serviceId: string) => [projectId, environmentId, serviceId].join(':');
const parseKey = (key: string) => {
  const [projectId, environmentId, serviceId] = key.split(':');
  return { projectId, environmentId, serviceId };
};

export const railway: HostingProvider = {
  async overview(token) {
    // Keys made for one workspace have no user behind them
    const me = await ask(token, queries.me).then((d) => d.me).catch((err) => {
      if (err?.code === KEY_REFUSED) return null;
      throw err;
    });
    const workspaces: any[] = me?.workspaces ?? (await ask(token, queries.workspaces)).apiToken?.workspaces ?? [];

    const projects = new Map<string, any>();
    for (const workspaceId of workspaces.length ? workspaces.map((w) => w.id) : [undefined]) {
      let after: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const { projects: answer } = await ask(token, queries.projects, { workspaceId, after });
        nodes(answer).forEach((p) => projects.set(p.id, p));
        after = answer?.pageInfo?.endCursor;
        if (!answer?.pageInfo?.hasNextPage || !after) break;
      }
    }

    const services = new Map<string, HostingService>();
    for (const project of projects.values()) {
      for (const env of nodes(project.environments).filter((e) => !e.isEphemeral)) {
        for (const s of nodes(env.serviceInstances)) {
          const id = serviceKey(project.id, env.id, s.serviceId);
          const domain = s.domains?.customDomains?.[0]?.domain ?? s.domains?.serviceDomains?.[0]?.domain;
          // A failed deployment leaves the version before it running
          const status = s.activeDeployments?.[0]?.status ?? s.latestDeployment?.status;
          services.set(id, {
            id,
            name: s.serviceName,
            type: `${project.name} · ${env.name}`,
            status: status ? SERVICE_STATES[status] ?? 'unknown' : 'not deployed',
            url: domain ? `https://${domain}` : null,
            consoleUrl: `https://railway.com/project/${project.id}/service/${s.serviceId}?environmentId=${env.id}`,
            updatedAt: time(s.updatedAt),
          });
        }
      }
    }

    // shortcut: deployments of the first 20 projects; ask in groups if users need more
    const ids = [...projects.keys()].slice(0, 20);
    const answer = ids.length ? await ask(token, queries.deployments(ids.length), Object.fromEntries(ids.map((id, i) => [`p${i}`, id]))).catch(optional) : null;
    const deployments = Object.values(answer ?? {}).flatMap(nodes).map((d) => {
      const serviceId = serviceKey(d.projectId, d.environmentId, d.serviceId);
      const state = DEPLOY_STATES[d.status] ?? d.status;
      return {
        id: d.id,
        serviceId,
        name: services.get(serviceId)?.name ?? d.meta?.repo ?? projects.get(d.projectId)?.name,
        url: d.staticUrl && d.status === 'SUCCESS' ? `https://${d.staticUrl}` : null,
        consoleUrl: `https://railway.com/project/${d.projectId}/service/${d.serviceId}?environmentId=${d.environmentId}&id=${d.id}`,
        state,
        created: time(d.createdAt),
        commit: firstLine(d.meta?.commitMessage),
        branch: d.meta?.branch ?? null,
        error: d.status === 'CRASHED' ? 'The service crashed after it started' : state === 'ERROR' ? 'The build or start failed' : null,
      };
    });

    const name = me?.name || workspaces[0]?.name;
    return {
      user: name ? { username: name, name, email: me?.email ?? '', avatar: me?.avatar ?? undefined } : null,
      services: [...services.values()],
      deployments,
    };
  },

  async serviceLogs(token, key) {
    const { deployments } = await ask(token, queries.latest, { input: { ...parseKey(key), status: { in: ['SUCCESS', 'CRASHED', 'SLEEPING'] } } });
    const [latest] = nodes(deployments);
    if (!latest) return ['[system] This service is not running.'];
    const { lines } = await ask(token, queries.serviceLogs, { id: latest.id });
    return lines?.length ? lines.map((l: any) => logLine(l.timestamp, l.message)) : ['[system] This service has not written any logs.'];
  },

  async buildLogs(token, id) {
    const { lines } = await ask(token, queries.buildLogs, { id });
    return (lines ?? []).map((l: any) => logLine(l.timestamp, l.message));
  },

  async variables(token, key) {
    const { serviceId, ...place } = parseKey(key);
    const [{ variables }, answer] = await Promise.all([
      ask(token, queries.variables, { ...place, serviceId }),
      ask(token, queries.names, place).catch(optional),
    ]);
    const list = answer?.environment?.variables;
    const own = nodes(list).filter((v) => v.serviceId === serviceId);
    const set = new Set(own.map((v) => v.name));
    const sealed = new Set<string>(own.filter((v) => v.isSealed).map((v) => v.name));
    return {
      variables: [
        ...Object.entries(variables ?? {})
          .filter(([name]) => !sealed.has(name))
          .map(([name, value]) => ({ key: name, value: String(value ?? ''), ...(name.startsWith('RAILWAY_') && !set.has(name) && { auto: true }) })),
        ...[...sealed].map((name) => ({ key: name, value: '', hidden: 'Sealed: Railway never shows it again.' })),
      ],
      ...((!list || list.pageInfo?.hasNextPage) && { notice: 'Railway did not say which variables are sealed. Sealed ones may be missing here.' }),
    };
  },

  // https://docs.railway.com/guides/deployment-actions
  rollback: {
    async versions(token, key) {
      const { projectId, environmentId, serviceId } = parseKey(key);
      const deploys = nodes((await ask(token, queries.versions, { input: parseKey(key), first: 50 })).deployments);
      const online = deploys.find((d) => ['SUCCESS', 'SLEEPING'].includes(d.status))?.id;
      return {
        versions: deploys
          .filter((d) => d.id === online || ['SUCCESS', 'SLEEPING', 'REMOVED', 'REMOVING'].includes(d.status))
          .slice(0, VERSIONS)
          .map((d) => ({
            id: d.id,
            created: time(d.createdAt),
            commit: firstLine(d.meta?.commitMessage) ?? firstLine(d.meta?.image),
            sha: d.meta?.commitHash ?? null,
            online: d.id === online,
            ...(d.id !== online && !d.canRollback && { refused: 'Railway no longer keeps this version. How long it does depends on the plan.' }),
          })),
        deploying: deploys.some((d) => ['BUILDING', 'QUEUED'].includes(DEPLOY_STATES[d.status])),
        effects: [
          'Railway starts the image of that version again, without a new build.',
          'Its environment variables come back with it.',
          'The next push goes online as usual and replaces it.',
        ],
        consoleUrl: `https://railway.com/project/${projectId}/service/${serviceId}?environmentId=${environmentId}`,
      };
    },
    /** Railway answers only "true": the deployment to follow is the first one after the latest of now. */
    async start(token, key, id) {
      const [latest] = nodes((await ask(token, queries.latest, { input: parseKey(key) })).deployments);
      await ask(token, queries.rollback, { id });
      return latest?.id ?? '';
    },
    async progress(token, key, id, before) {
      const deploys = nodes((await ask(token, queries.versions, { input: parseKey(key), first: 10 })).deployments);
      const [latest] = deploys;
      if (latest && latest.id !== before) {
        return progressOf(DEPLOY_STATES[latest.status], latest.status === 'CRASHED' ? 'The version crashed after it started.' : null);
      }
      return { state: ['SUCCESS', 'SLEEPING'].includes(deploys.find((d) => d.id === id)?.status) ? 'done' : 'running' };
    },
  },
};
