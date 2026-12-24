import { firstLine, graphql, time, type HostingProvider } from './http';

// The API of flyctl: https://github.com/superfly/fly-go

const MAX_PAGES = 5;

export const queries = {
  apps: `query ($after: String) {
    apps(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id name status deployed hostname
        organization { name }
        currentRelease { createdAt }
        releases(first: 5) { nodes { id version status description createdAt } }
      }
    }
  }`,
};

/** Newer keys ("fm2_…") have their own scheme; the older ones are plain bearer tokens. */
export function flyAuthorization(token: string): string {
  const key = token.replace(/^(FlyV1|Bearer)\s+/i, '');
  return `${/(^|,)fm\d/.test(key) ? 'FlyV1' : 'Bearer'} ${key}`;
}

const STATES: Record<string, string> = { deployed: 'live', running: 'live', suspended: 'suspended', pending: 'not deployed', dead: 'stopped' };

function releaseState(status = ''): string {
  if (/fail|interrupt/i.test(status)) return 'ERROR';
  if (/succe|complete/i.test(status)) return 'READY';
  if (/run|pend|progress/i.test(status)) return 'BUILDING';
  return status.toUpperCase() || 'UNKNOWN';
}

export const fly: HostingProvider = {
  async overview(token) {
    const apps: any[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = (await graphql('Fly.io', 'https://api.fly.io/graphql', flyAuthorization(token), queries.apps, { after })).apps;
      apps.push(...(answer?.nodes ?? []));
      after = answer?.pageInfo?.endCursor;
      if (!answer?.pageInfo?.hasNextPage || !after) break;
    }

    const organizations = [...new Set(apps.map((a) => a.organization?.name).filter(Boolean))].join(', ');
    return {
      user: organizations ? { username: organizations, name: organizations, email: '' } : null,
      services: apps.map((a) => ({
        id: a.id,
        name: a.name,
        type: 'app',
        status: STATES[a.status] ?? (a.status || 'unknown'),
        url: a.deployed && a.hostname ? `https://${a.hostname}` : null,
        consoleUrl: `https://fly.io/apps/${a.name}`,
        updatedAt: time(a.currentRelease?.createdAt),
      })),
      deployments: apps.flatMap((a) =>
        (a.releases?.nodes ?? []).map((r: any) => ({
          id: r.id,
          serviceId: a.id,
          name: a.name,
          url: null,
          consoleUrl: `https://fly.io/apps/${a.name}/releases`,
          state: releaseState(r.status),
          created: time(r.createdAt),
          commit: firstLine(r.description) ?? `v${r.version}`,
          branch: null,
          error: releaseState(r.status) === 'ERROR' ? `Release v${r.version} failed` : null,
        }))
      ),
    };
  },
};
