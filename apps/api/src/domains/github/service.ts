import type { GithubStatus, RepoCollaborator, RepoOverview, RepoSummary } from '@servx/types';

import { LIMITED, lastPage, list, request, toGithubError } from './client';
import { appName } from './token';

const DAY = 24 * 60 * 60 * 1000;
/** The page draws this many days, today included. */
const ACTIVITY_DAYS = 16 * 7;

/** Tokens of a GitHub App reach private repositories only where the app is installed. */
const isAppToken = (token: string) => token.startsWith('ghu_');
const getInstallations = async (token: string) => (await list(token, '/user/installations', { key: 'installations' })).rows;

export async function fetchRepos(token: string): Promise<RepoSummary[]> {
  const installed = async () => {
    const installations = await getInstallations(token);
    const lists = await Promise.all(
      installations.map((i) => list(token, `/user/installations/${i.id}/repositories`, { key: 'repositories' }).catch(() => ({ rows: [] })))
    );
    return lists.flatMap((l) => l.rows);
  };
  const [own, app] = await Promise.all([
    list(token, '/user/repos', { params: { sort: 'updated' } }),
    isAppToken(token) ? installed().catch(() => []) : [],
  ]);

  const repos = new Map([...app, ...own.rows].map((repo) => [repo.id, repo]));
  return [...repos.values()]
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .map((repo) => ({
      id: repo.id,
      name: repo.name,
      full_name: repo.full_name,
      private: repo.private,
      description: repo.description,
      html_url: repo.html_url,
      language: repo.language,
      stargazers_count: repo.stargazers_count,
      updated_at: repo.updated_at,
      owner: { login: repo.owner.login, avatar_url: repo.owner.avatar_url },
    }));
}

/** Who is connected, and where they choose what the ServX app may read. */
export async function fetchStatus(token: string): Promise<GithubStatus> {
  const [user, installations] = await Promise.all([request(token, '/user'), isAppToken(token) ? getInstallations(token).catch(() => []) : null]);
  const status: GithubStatus = { connected: true, login: user.data.login };
  if (!installations) return status;

  // GitHub makes an app's address from its name
  const slug =
    installations[0]?.app_slug ??
    (await appName(token).catch(() => undefined))?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { ...status, app: { installed: installations.length > 0, url: slug ? `https://github.com/apps/${slug}/installations/new` : null } };
}

const commitDate = (c: any): string => c.commit.committer?.date ?? c.commit.author?.date;

async function fetchCommits(token: string, path: string) {
  try {
    const since = new Date(Math.floor(Date.now() / DAY) * DAY - (ACTIVITY_DAYS - 1) * DAY).toISOString();
    const { rows, more } = await list(token, `${path}/commits`, { params: { since } });
    const days = new Map<string, number>();
    for (const c of rows) {
      const day = commitDate(c).slice(0, 10);
      days.set(day, (days.get(day) ?? 0) + 1);
    }
    // A quiet repository still has a last commit
    const latest = rows.length >= 5 ? rows : (await request(token, `${path}/commits`, { per_page: 5 })).data;
    return {
      activity: { days: [...days].map(([date, count]) => ({ date, count })), total: rows.length, more },
      commits: latest.slice(0, 5).map((c: any) => ({
        sha: c.sha,
        message: c.commit.message.split('\n')[0],
        author: c.author?.login ?? c.commit.author?.name ?? 'unknown',
        date: commitDate(c),
        url: c.html_url,
      })),
    };
  } catch (err: any) {
    // 409: the repository is still empty
    if (err?.response?.status === 409) return { activity: { days: [], total: 0, more: false }, commits: [] };
    throw err;
  }
}

async function fetchDeployments(token: string, path: string, htmlUrl: string) {
  const { data } = await request(token, `${path}/deployments`, { per_page: 5 });
  // A deployment carries no result of its own: GitHub keeps that in its list of statuses, newest first
  return Promise.all(
    data.map(async (d: any) => {
      const latest = await request(token, `${path}/deployments/${d.id}/statuses`, { per_page: 1 }).then((res) => res.data[0], () => undefined);
      return {
        id: d.id,
        environment: d.environment,
        state: latest?.state,
        created_at: d.created_at,
        creator: d.creator?.login,
        creator_avatar: d.creator?.avatar_url,
        url: latest?.environment_url || latest?.log_url || `${htmlUrl}/deployments`,
      };
    })
  );
}

const repoPath = (owner: string, repo: string) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

export async function fetchRepoDetails(token: string, owner: string, repo: string): Promise<RepoOverview> {
  const path = repoPath(owner, repo);
  const { data: r } = await request(token, path);

  /** A part GitHub keeps back is named with the reason; the rest of the page still shows. */
  const refused: RepoOverview['refused'] = {};
  const part = async <T>(name: keyof typeof refused, read: Promise<T>, none: T): Promise<T> => {
    try {
      return await read;
    } catch (err: any) {
      const reason = toGithubError(err) as Error & { code?: string };
      if (err?.response?.status === 401 || reason.code === LIMITED) throw err;
      refused[name] = reason.message;
      return none;
    }
  };

  const [{ activity, commits }, contributors, languages, deployments, pulls] = await Promise.all([
    part('commits', fetchCommits(token, path), { activity: { days: [], total: 0, more: false }, commits: [] }),
    part(
      'contributors',
      request(token, `${path}/contributors`, { per_page: 10 }).then(({ data }) =>
        // An empty repository answers with nothing at all
        (Array.isArray(data) ? data : []).map((c: any) => ({ login: c.login, avatar_url: c.avatar_url, contributions: c.contributions, html_url: c.html_url }))
      ),
      []
    ),
    part('languages', request(token, `${path}/languages`).then(({ data }) => Object.entries(data).map(([name, bytes]) => ({ name, bytes: bytes as number }))), []),
    part('deployments', fetchDeployments(token, path, r.html_url), []),
    part(
      'pulls',
      request(token, `${path}/pulls`, { state: 'open', per_page: 1 }).then((res) => (res.data.length ? lastPage(res.headers?.link) : 0) as number | null),
      null
    ),
  ]);

  return {
    details: {
      id: r.id,
      name: r.name,
      full_name: r.full_name,
      private: r.private,
      html_url: r.html_url,
      description: r.description,
      created_at: r.created_at,
      updated_at: r.updated_at,
      language: r.language,
      stars: r.stargazers_count,
      forks: r.forks_count,
      // GitHub counts pull requests as issues
      open_issues: r.open_issues_count - (pulls ?? 0),
      open_pulls: pulls,
      owner: { login: r.owner?.login ?? owner },
      // GitHub shows the access list to people who can push
      canSeeAccess: Boolean(r.permissions?.push || r.permissions?.admin),
    },
    activity,
    commits,
    contributors,
    languages,
    deployments,
    refused,
  };
}

export async function fetchCollaborators(token: string, owner: string, repo: string): Promise<RepoCollaborator[]> {
  const { rows } = await list(token, `${repoPath(owner, repo)}/collaborators`);
  return rows.map((p) => ({ login: p.login, avatar_url: p.avatar_url, html_url: p.html_url, role: p.role_name }));
}
