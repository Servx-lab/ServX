import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);
process.env.GITHUB_CLIENT_ID = 'Iv23test';
process.env.GITHUB_CLIENT_SECRET = 'secret';

type Row = Record<string, any>;
let vault: Row[] = [];
let grant: any = null;

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      const filters: [string, unknown][] = [];
      let change: Row | null = null;
      let remove = false;
      const hits = () => vault.filter((row) => filters.every(([k, v]) => row[k] === v));
      const query: any = {
        select: () => query,
        eq: (k: string, v: unknown) => (filters.push([k, v]), query),
        update: (row: Row) => ((change = row), query),
        delete: () => ((remove = true), query),
        upsert: async (row: Row) => {
          vault = [...vault.filter((r) => r.user_id !== row.user_id), { ...row }];
          return { error: null };
        },
        maybeSingle: async () => ({ data: hits()[0] ?? null, error: null }),
        then: (resolve: (result: unknown) => void) => {
          const rows = hits();
          if (change) rows.forEach((row) => Object.assign(row, change));
          if (remove) vault = vault.filter((row) => !rows.includes(row));
          resolve({ data: rows, error: null });
        },
      };
      return query;
    },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({
  cacheGet: async () => null,
  cacheSet: async () => undefined,
  cacheDel: async () => undefined,
  cacheDelPattern: async () => undefined,
}));
jest.mock('../src/domains/admin/service', () => ({
  getTeamGrant: async () => grant,
  canSeeRepo: ({ repoKeys }: any, name: string) => repoKeys.includes(name),
}));

import { getGitHubStatus, getRepoDetails, getRepos } from '../src/domains/github/controller';
import { fetchRepoDetails, fetchRepos } from '../src/domains/github/service';
import { getGithubToken, removeGithubToken, saveGithubToken } from '../src/domains/github/token';

const HOUR = 3_600_000;
const inHours = (n: number) => new Date(Date.now() + n * HOUR).toISOString();

/** GitHub: which tokens it accepts, and what it answers. */
let valid: Set<string>;
let refreshAnswer: () => Row;
let answers: (path: string, params: Row, token: string) => { status?: number; data?: unknown; headers?: Row };
let calls: string[];

beforeEach(() => {
  valid = new Set(['ghu_good']);
  calls = [];
  grant = null;
  vault = [];
  refreshAnswer = () => {
    valid = new Set(['ghu_new']);
    return { access_token: 'ghu_new', refresh_token: 'ghr_2', expires_in: 28_800 };
  };
  answers = () => ({ data: [] });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(axios, 'request').mockImplementation(async (config: any) => {
    const { method = 'get', url, params = {}, headers = {} } = config;
    calls.push(`${method} ${url}`);
    const fail = (status: number, data: unknown = {}, h: Row = {}) => {
      throw Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data, headers: h } });
    };
    if (url.endsWith('/access_token')) return { data: refreshAnswer() };
    if (url.includes('/applications/')) return { data: { app: { name: 'ServX Lab' } } };
    const token = headers.Authorization.replace('Bearer ', '');
    if (!valid.has(token)) return fail(401, { message: 'Bad credentials' });
    const path = url.replace('https://api.github.com', '');
    const { status = 200, data, headers: h = {} } = path === '/user' ? { data: { login: 'sam', id: 7 } } : answers(path, params, token);
    return status < 300 ? { status, data, headers: h } : (fail(status, data, h) as never);
  });
});
afterEach(() => jest.restoreAllMocks());

const connect = async (expiry: string | null = inHours(5), uid = 'u', token = 'ghu_good') => {
  valid.add(token);
  await saveGithubToken(uid, token, 'ghr_1');
  vault.find((row) => row.user_id === uid)!.token_expiry = expiry;
  calls = [];
};
const refreshes = () => calls.filter((c) => c.endsWith('/access_token')).length;

/** Runs a route and gives back what it answered. */
async function ask(route: any, params: Row = {}, query: Row = {}, uid = 'u'): Promise<any> {
  let result: any;
  await route({ user: { uid }, params, query }, { setHeader: () => undefined, json: (body: unknown) => (result = body) }, (err: any) => (result = { failed: err.statusCode, code: err.code, message: err.message }));
  return result;
}

describe('the GitHub connection', () => {
  it('stores a sign-in encrypted, with its owner and a life of 7 hours', async () => {
    expect(await saveGithubToken('u', 'ghu_good', 'ghr_1')).toBe(true);
    expect(vault[0]).toMatchObject({ github_id: '7', github_username: 'sam', status: 'connected' });
    expect(JSON.stringify(vault)).not.toMatch(/ghu_good|ghr_1/);
    expect(Date.parse(vault[0].token_expiry) - Date.now()).toBeGreaterThan(6.9 * HOUR);
    expect(await getGithubToken('u')).toEqual({ accessToken: 'ghu_good' });
  });

  it('ignores a Google token and one GitHub no longer accepts', async () => {
    await connect();
    expect(await saveGithubToken('u', 'ya29.google', 'r')).toBe(false);
    expect(await saveGithubToken('u', 'ghu_old', 'r')).toBe(false);
    expect(await getGithubToken('u')).toEqual({ accessToken: 'ghu_good' });
  });

  it('refreshes once for many requests, before the token ends', async () => {
    await connect(inHours(0.05));
    const tokens = await Promise.all(Array.from({ length: 8 }, () => getGithubToken('u')));
    expect(new Set(tokens.map((t) => t.accessToken))).toEqual(new Set(['ghu_new']));
    expect(refreshes()).toBe(1);
    expect(Date.parse(vault[0].token_expiry) - Date.now()).toBeGreaterThan(7.9 * HOUR);
  });

  it('refreshes a token of unknown age, and one GitHub refuses early', async () => {
    await connect(null);
    expect(await getGithubToken('u')).toEqual({ accessToken: 'ghu_new' });

    valid = new Set();
    await connect(inHours(5));
    valid = new Set();
    expect(await ask(getRepos)).toEqual([]);
    expect(refreshes()).toBe(1);
  });

  it('keeps a good token when the refresh is refused for the wrong server secret', async () => {
    await connect(null);
    refreshAnswer = () => ({ error: 'incorrect_client_credentials' });
    expect(await getGithubToken('u')).toEqual({ accessToken: 'ghu_good' });
    expect(vault[0].encrypted_refresh_token).toBeTruthy();
  });

  it('asks to connect again once nothing works any more', async () => {
    await connect(inHours(-1));
    valid = new Set();
    refreshAnswer = () => ({ error: 'bad_refresh_token' });
    expect(await ask(getRepos)).toMatchObject({ failed: 401, code: 'GITHUB_NOT_CONNECTED' });
    expect(await ask(getGitHubStatus)).toEqual({ connected: false });
    expect(refreshes()).toBe(1); // the dead refresh token is not tried again
  });

  it('disconnects here and at GitHub', async () => {
    await connect();
    await removeGithubToken('u');
    expect(vault).toEqual([]);
    expect(calls).toEqual(['delete https://api.github.com/applications/Iv23test/token']);
  });
});

describe('reading repositories', () => {
  const repo = (id: number, name = `sam/r${id}`) => ({ id, name: name.split('/')[1], full_name: name, private: true, updated_at: inHours(-id), owner: { login: name.split('/')[0] } });

  it('reads every page, and private repositories the app is installed on', async () => {
    answers = (path, { page }) => {
      if (path === '/user/repos') return { data: [repo(page)], headers: { link: '<https://api.github.com/user/repos?per_page=100&page=3>; rel="last"' } };
      if (path === '/user/installations') return { data: { installations: [{ id: 5, app_slug: 'servx' }] } };
      return { data: { repositories: [repo(1), repo(9, 'acme/hidden')] } };
    };
    expect((await fetchRepos('ghu_good')).map((r) => r.full_name)).toEqual(['sam/r1', 'sam/r2', 'sam/r3', 'acme/hidden']);
  });

  it('separates issues from pull requests and names what GitHub keeps back', async () => {
    answers = (path) => {
      if (path === '/repos/o/r') return { data: { id: 1, html_url: 'https://github.com/o/r', owner: { login: 'o' }, open_issues_count: 9, permissions: { push: true } } };
      if (path.endsWith('/pulls')) return { data: [{}], headers: { link: '<https://api.github.com/x?per_page=1&page=4>; rel="last"' } };
      if (path.endsWith('/statuses')) return { data: [{ state: 'success', environment_url: 'https://live.test' }] };
      if (path.endsWith('/deployments')) return { data: [{ id: 1, environment: 'production', creator: null }] };
      if (path.endsWith('/languages')) return { data: { Go: 1 } };
      if (path.endsWith('/contributors')) return { status: 403, data: { message: 'Resource not accessible by integration' } };
      return { data: [{ sha: 'a', html_url: 'u', commit: { message: 'One\n\ntwo', author: null, committer: { date: inHours(0) } }, author: null }] };
    };
    const result = await fetchRepoDetails('ghu_good', 'o', 'r');
    expect(result.details).toMatchObject({ open_issues: 5, open_pulls: 4, canSeeAccess: true });
    expect(result.deployments).toEqual([expect.objectContaining({ state: 'success', url: 'https://live.test' })]);
    expect(result.commits[0]).toMatchObject({ message: 'One', author: 'unknown' });
    expect(result.activity.total).toBe(1);
    expect(result.refused).toEqual({ contributors: 'The ServX app on GitHub is not allowed to read this.' });
  });

  it('shows an empty repository', async () => {
    answers = (path) => {
      if (path === '/repos/o/r') return { data: { id: 1, owner: { login: 'o' }, open_issues_count: 0 } };
      if (path.endsWith('/commits')) return { status: 409, data: { message: 'Git Repository is empty.' } };
      if (path.endsWith('/contributors')) return { status: 204, data: '' };
      return { data: path.endsWith('/languages') ? {} : [] };
    };
    expect(await fetchRepoDetails('ghu_good', 'o', 'r')).toMatchObject({ commits: [], contributors: [], refused: {}, activity: { total: 0 } });
  });

  it('says when GitHub limits requests, and refuses names that are no repository', async () => {
    await connect();
    answers = () => ({ status: 403, data: { message: 'API rate limit exceeded' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.now() / 1000 + 590) } });
    expect(await ask(getRepos)).toMatchObject({ failed: 422, message: expect.stringContaining('10 minutes') });
    calls = [];
    expect(await ask(getRepoDetails, { owner: '..', repo: 'user' })).toMatchObject({ failed: 422 });
    expect(calls).toEqual([]);
  });

  it('shows a teammate only the repositories the owner shares, without the access list', async () => {
    await connect(inHours(5), 'owner', 'ghu_owner');
    grant = { ownerId: 'owner', permissions: { repoKeys: ['sam/r1'] } };
    answers = (path) => {
      if (path === '/user/repos') return { data: [repo(1), repo(2)] };
      if (path.startsWith('/user/')) return { data: { installations: [] } };
      if (path === '/repos/sam/r1') return { data: { ...repo(1), open_issues_count: 0, permissions: { admin: true } } };
      return { data: path.endsWith('/languages') ? {} : [] };
    };
    expect((await ask(getRepos, {}, { shared: '1' }, 'mate')).map((r: any) => [r.full_name, r.shared])).toEqual([['sam/r1', true]]);
    expect(await ask(getRepos, {}, {}, 'mate')).toMatchObject({ failed: 401 });
    expect((await ask(getRepoDetails, { owner: 'sam', repo: 'r1' }, {}, 'mate')).details.canSeeAccess).toBe(false);
    expect(await ask(getRepoDetails, { owner: 'sam', repo: 'r2' }, {}, 'mate')).toMatchObject({ failed: 401 });
  });
});
