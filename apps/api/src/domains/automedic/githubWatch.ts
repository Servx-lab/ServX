import axios from 'axios';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { mapWithConcurrency } from '../exposure/discovery';
import { LIMITED, NOT_CONNECTED, request, toGithubError } from '../github/client';
import { withGithub } from '../github/token';
import { noticePushes } from '../packages/watch';
import { endIncident, openGithubIncidents, recordRuns, WORKS_AGAIN, type Run } from './incidents';

// https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api

const DAY = 24 * 60 * 60 * 1000;
/** A repository without a push for this long has nothing new to deploy. */
const ACTIVE = 14 * DAY;
const MAX_REPOS = 15;
const PAUSE = 5 * 60 * 1000;

export interface GithubWatch {
  checkedAt?: string;
  repos: string[];
  /** What GitHub kept back, by repository. */
  refused: { repo: string; part: string; reason: string }[];
  error?: string;
}

/** What the last check of each user saw. Empty after a restart, and full again half a minute later. */
const watches = new Map<string, GithubWatch>();
export const getWatch = (uid: string): GithubWatch | undefined => watches.get(uid);
export const usersWatching = (repo: string): string[] =>
  [...watches].filter(([, watch]) => watch.repos.some((name) => name.toLowerCase() === repo.toLowerCase())).map(([uid]) => uid);

// ─── Asking only for what changed ─────────────────────────────────────────────

/** An answer GitHub has not changed since costs nothing of the hourly limit. */
const seen = new Map<string, { etag: string; data: any }>();
const MAX_SEEN = 3000;

/** `pick` keeps what is needed: GitHub sends half a megabyte for thirty runs. */
async function readIfChanged<T>(uid: string, token: string, path: string, params: Record<string, string | number>, pick: (data: any) => T): Promise<T> {
  const key = `${uid} ${path}`;
  const before = seen.get(key);
  const res = await axios.request({
    url: `https://api.github.com${path}`,
    params,
    timeout: 10_000,
    validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(before && { 'If-None-Match': before.etag }),
    },
  });
  if (res.status === 304 && before) return before.data;
  if (seen.size > MAX_SEEN) seen.clear();
  const data = pick(res.data);
  if (res.headers?.etag) seen.set(key, { etag: String(res.headers.etag), data });
  return data;
}

// ─── What a repository deploys and runs ───────────────────────────────────────

interface Repo {
  full_name: string;
  name: string;
  default_branch: string;
  pushed_at: string;
}

const toRepos = (rows: any[] = []): Repo[] => rows.map(({ full_name, name, default_branch, pushed_at }) => ({ full_name, name, default_branch, pushed_at }));

async function activeRepos(uid: string, token: string): Promise<Repo[]> {
  const installed = async (): Promise<Repo[]> => {
    const ids: number[] = await readIfChanged(uid, token, '/user/installations', { per_page: 100 }, (d) => (d.installations ?? []).map((i: any) => i.id));
    const lists = await Promise.all(
      ids.map((id) => readIfChanged(uid, token, `/user/installations/${id}/repositories`, { per_page: 100 }, (d) => toRepos(d.repositories)).catch(() => []))
    );
    return lists.flat();
  };
  const [own, app] = await Promise.all([
    readIfChanged(uid, token, '/user/repos', { sort: 'pushed', per_page: 50 }, toRepos),
    // shortcut: the first 100 private repositories of each installation; the webhook covers the rest
    token.startsWith('ghu_') ? installed().catch(() => []) : [],
  ]);
  const repos = new Map<string, Repo>([...app, ...own].map((repo: Repo) => [repo.full_name, repo]));
  void noticePushes(uid, [...repos.values()]);
  return [...repos.values()]
    .filter((repo) => Date.parse(repo.pushed_at) > Date.now() - ACTIVE)
    .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))
    .slice(0, MAX_REPOS);
}

/** The result of a deployment never changes once it is final, so it is read once. */
const finished = new Map<number, any>();
const FINAL = ['success', 'failure', 'error', 'inactive'];

async function readDeployments(uid: string, token: string, repo: Repo): Promise<Run[]> {
  const path = `/repos/${repo.full_name}/deployments`;
  const all = await readIfChanged(uid, token, path, { per_page: 20 }, (rows: any[]) =>
    rows.map((d) => ({ id: d.id, ref: d.ref, sha: d.sha, environment: d.environment, production_environment: d.production_environment, created_at: d.created_at, by: d.creator?.login }))
  );
  return mapWithConcurrency(
    // What GitHub Actions deploys is read as a run, with its log
    all.filter((d) => d.by !== 'github-actions[bot]' && Date.parse(d.created_at) > Date.now() - ACTIVE), 5, async (d): Promise<Run> => {
    let status = finished.get(d.id);
    if (!status) {
      status = await readIfChanged(uid, token, `${path}/${d.id}/statuses`, { per_page: 1 }, ([s]: any[]) =>
        s && { state: s.state, description: s.description, created_at: s.created_at, url: s.log_url || s.target_url }
      );
      if (FINAL.includes(status?.state)) {
        if (finished.size > MAX_SEEN) finished.clear();
        finished.set(d.id, status);
      }
    }
    const said = String(status?.description ?? '');
    const environment = String(d.environment ?? '');
    // "ref" is a branch, or for Vercel the commit once more
    const branch = d.ref === d.sha ? null : d.ref;
    const production = Boolean(d.production_environment || /^production/i.test(environment));
    return {
      // Vercel names its own deployment in the text, so both sides know the same failure
      id: /\bdpl_\w+/.exec(said)?.[0] ?? `deployment-${d.id}`,
      name: environment ? `${repo.name} › ${environment}` : repo.name,
      // Without a branch, a preview may only be compared with itself
      group: `${repo.full_name} deploy ${environment} ${branch ?? (production ? '' : d.sha)}`,
      ok: status?.state === 'success' ? true : ['failure', 'error'].includes(status?.state) ? false : null,
      at: Date.parse(status?.created_at ?? d.created_at),
      error: said.split('—')[0].trim() || null,
      production,
      repo: repo.full_name,
      sha: d.sha,
      branch,
      url: status?.url || null,
    };
  });
}

async function readActions(uid: string, token: string, repo: Repo): Promise<Run[]> {
  return readIfChanged(uid, token, `/repos/${repo.full_name}/actions/runs`, { per_page: 30 }, ({ workflow_runs: runs = [] }) => runs
    // Reviews and updates that GitHub's own bots start are not the user's pipeline
    .filter((r: any) => !/^dynamic\/(?!pages)/.test(r.path ?? '') && Date.parse(r.updated_at) > Date.now() - ACTIVE)
    .map((r: any): Run => ({
      id: `run-${r.id}-${r.run_attempt ?? 1}`,
      name: `${repo.name} › ${r.name}`,
      group: `${repo.full_name} run ${r.workflow_id} ${r.head_branch ?? ''}`,
      ok: r.conclusion === 'success' ? true : ['failure', 'timed_out', 'startup_failure'].includes(r.conclusion) ? false : null,
      at: Date.parse(r.updated_at),
      error: r.conclusion === 'timed_out' ? 'the time limit was reached' : 'the pipeline failed',
      production: r.head_branch === repo.default_branch && r.event !== 'pull_request',
      repo: repo.full_name,
      sha: r.head_sha,
      branch: r.head_branch,
      message: r.display_title,
      url: r.html_url,
    })));
}

/** Vercel reports previews without their branch: the pull request of the commit knows it. */
async function addBranch(token: string, run: Run): Promise<Run> {
  if (run.branch || run.ok !== false) return run;
  if (run.production) return run;
  const { data } = await request(token, `/repos/${run.repo}/commits/${run.sha}/branches-where-head`).catch(() => ({ data: [] }));
  const branch = data[0]?.name;
  if (branch) return { ...run, branch };
  const pulls = await request(token, `/repos/${run.repo}/commits/${run.sha}/pulls`, { per_page: 1 }).catch(() => ({ data: [] }));
  return { ...run, branch: pulls.data[0]?.head?.ref ?? null };
}

/** Ends incidents whose branch is gone, or whose branch deployed a newer commit well. */
async function closeOutdated(uid: string, token: string, runs: Run[]) {
  for (const row of await openGithubIncidents(uid)) {
    const { repo, branch, sha, runId = '' } = row.metadata;
    try {
      if (!branch) {
        // A preview of a version that was replaced before its branch could be read
        if (!row.metadata.production) await endIncident(row, 'No branch has this version any more.');
        continue;
      }
      const head = await readIfChanged(uid, token, `/repos/${repo}/branches/${encodeURIComponent(branch)}`, {}, (d) => d.commit?.sha as string);
      const better = !runId.startsWith('run-') && head !== sha && runs.find((r) => r.repo === repo && r.sha === head && r.ok && !r.id.startsWith('run-') && r.name === row.metadata.name);
      if (better) await endIncident(row, WORKS_AGAIN, head, better.url ?? undefined);
    } catch (err: any) {
      if (err?.response?.status === 404) await endIncident(row, 'Its branch was deleted.');
      else throw err;
    }
  }
}

async function readGithub(uid: string): Promise<GithubWatch> {
  return withGithub(uid, async (token) => {
    const refused: GithubWatch['refused'] = [];
    const repos = await activeRepos(uid, token);
    const part = (repo: Repo, name: string, read: Promise<Run[]>) =>
      read.catch((err) => {
        const reason = toGithubError(err) as Error & { code?: string };
        if (err?.response?.status === 401 || reason.code === LIMITED) throw err;
        refused.push({ repo: repo.full_name, part: name, reason: reason.message });
        return [] as Run[];
      });
    const lists = await mapWithConcurrency(repos, 4, async (repo) => {
      const [deployments, actions] = await Promise.all([part(repo, 'deployments', readDeployments(uid, token, repo)), part(repo, 'actions', readActions(uid, token, repo))]);
      return [...deployments, ...actions];
    });
    const runs = await mapWithConcurrency(lists.flat(), 5, (run) => nameBranch(token, run));
    await recordRuns({ uid, source: 'github', label: 'GitHub', connectionId: null, runs });
    await closeOutdated(uid, token, runs);
    return { checkedAt: new Date().toISOString(), repos: repos.map((r) => r.full_name), refused };
  });
}

const branches = new Map<string, string | null>();
async function nameBranch(token: string, run: Run): Promise<Run> {
  // Vercel's id comes from a text that anyone can write into their own repository
  const key = `${run.repo} ${run.id}`;
  if (!branches.has(key)) {
    const named = await addBranch(token, run);
    if (named === run) return run;
    if (branches.size > MAX_SEEN) branches.clear();
    branches.set(key, named.branch ?? null);
  }
  return { ...run, branch: branches.get(key) };
}

// ─── When ─────────────────────────────────────────────────────────────────────

const checking = new Map<string, Promise<void>>();
const again = new Set<string>();
const paused = new Map<string, { until: number; connection?: string }>();

/** Checks one user now. A second call while one runs makes it run once more, so nothing is missed. */
export function checkGithub(uid: string, connection?: string): Promise<void> {
  const current = checking.get(uid);
  if (current) {
    again.add(uid);
    return current;
  }
  const run = (async () => {
    do {
      again.delete(uid);
      try {
        watches.set(uid, await readGithub(uid));
        paused.delete(uid);
      } catch (err) {
        const reason = toGithubError(err) as Error & { code?: string };
        watches.set(uid, { repos: [], refused: [], ...watches.get(uid), error: reason.message });
        // A connection that ended stays so until the user connects again, which changes its date
        if (reason.code === NOT_CONNECTED) paused.set(uid, { until: Infinity, connection });
        else paused.set(uid, { until: Date.now() + (reason.code === LIMITED ? PAUSE : 0) });
        console.warn(`[Auto-Medic] GitHub of user ${uid} could not be checked:`, reason.message);
      }
    } while (again.has(uid) && !paused.has(uid));
  })().finally(() => checking.delete(uid));
  checking.set(uid, run);
  return run;
}

/** One round over everyone who connected GitHub. */
export async function checkAllGithub(): Promise<void> {
  const { data, error } = await supabaseAdmin.from('github_vault').select('user_id, updated_at').eq('status', 'connected');
  if (error) throw error;
  const due = (data ?? []).filter(({ user_id, updated_at }: any) => {
    const pause = paused.get(user_id);
    return !pause || (pause.until === Infinity ? pause.connection !== updated_at : pause.until <= Date.now());
  });
  await mapWithConcurrency(due, 5, ({ user_id, updated_at }: any) => checkGithub(user_id, updated_at));
}

/** GitHub said that something happened in this repository: look now instead of at the next round. */
export function nudge(repo: string): void {
  for (const uid of usersWatching(repo)) void checkGithub(uid);
}
