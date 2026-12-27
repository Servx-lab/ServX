import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';
import crypto from 'crypto';

process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);

type Row = Record<string, any>;
let db: Record<string, Row[]> = {};
let refused = false;

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((row: Row) => boolean)[] = [];
      let change: Row | null = null;
      let remove = false;
      let answer: Row[] | null = null;
      let limit = Infinity;
      const run = () => {
        if (refused) return { data: null, error: new Error('database down') };
        const all = (db[table] ??= []);
        const hits = answer ?? all.filter((row) => filters.every((f) => f(row)));
        if (change) hits.forEach((row) => Object.assign(row, change));
        if (remove) db[table] = all.filter((row) => !hits.includes(row));
        const sorted = table === 'incidents' ? [...hits].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)) : hits;
        return { data: structuredClone(sorted.slice(0, limit)), error: null };
      };
      const query: any = {
        select: () => query,
        eq: (k: string, v: unknown) => (filters.push((row) => row[k] === v), query),
        in: (k: string, v: unknown[]) => (filters.push((row) => v.includes(row[k])), query),
        order: () => query,
        limit: (n: number) => ((limit = n), query),
        update: (row: Row) => ((change = row), query),
        delete: () => ((remove = true), query),
        upsert: (rows: Row[]) => {
          const all = (db[table] ??= []);
          answer = rows.filter((row) => !all.some((old) => old.id === row.id));
          all.push(...answer);
          return query;
        },
        maybeSingle: async () => ({ ...run(), data: run().data?.[0] ?? null }),
        then: (resolve: (result: unknown) => void) => resolve(run()),
      };
      return query;
    },
  },
}));
jest.mock('../src/domains/github/token', () => ({ withGithub: (_uid: string, read: (token: string) => unknown) => read('ghu_test') }));
const logs: { lines: string[] | Error } = { lines: [] };
jest.mock('../src/domains/connections/service', () => ({
  getDeploymentLogs: async () => {
    if (logs.lines instanceof Error) throw logs.lines;
    return logs.lines;
  },
  getHostingEnvironmentVariables: async () => {
    if (variables.answer instanceof Error) throw variables.answer;
    return { variables: variables.answer };
  },
  getHostingProviderStatus: async () => ({ connected: false }),
}));
const variables: { answer: Row[] | Error } = { answer: [] };

import { checkGithub, getWatch, usersWatching } from '../src/domains/automedic/githubWatch';
import { missingPermissions, setUpGithubApp, webhookSecret } from '../src/domains/automedic/githubApp';
import { syncDeployments } from '../src/domains/automedic/hostingWatch';
import { matchPath } from '../src/domains/automedic/investigate';
import { auditEmitter } from '../src/domains/operations/auditEmitter';

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const REPO = 'sam/shop';
const LOG = "src/cart.ts(4,7): error TS2322: Type 'string' is not assignable to type 'number'.";

/** GitHub: what each path answers. A number is an HTTP error. */
let github: Record<string, any>;
let calls: { path: string; etag?: string }[];
let uid: string;
let users = 0;

const commit = (sha: string, files: string[]) => ({
  sha, html_url: `https://github.com/${REPO}/commit/${sha}`, files: files.map((filename) => ({ filename })),
  commit: { message: 'Round the total\n\nmore', author: { name: 'Sam' }, committer: { date: ago(9) } }, author: { login: 'sam' },
});
const run = (id: number, conclusion: string | null, minutes: number, more: Row = {}) => ({
  id, run_attempt: 1, name: 'Tests', workflow_id: 7, head_branch: 'main', head_sha: `sha${id}`, event: 'push', conclusion,
  updated_at: ago(minutes), html_url: `https://github.com/${REPO}/actions/runs/${id}`, display_title: 'Round the total', ...more,
});
const failRun = (id: number, minutes: number, more?: Row) => {
  github[`/repos/${REPO}/actions/runs`].workflow_runs.push(run(id, 'failure', minutes, more));
  github[`/repos/${REPO}/actions/runs/${id}/attempts/1/jobs`] = {
    jobs: [{ id: id * 10, name: 'build', conclusion: 'failure', completed_at: ago(minutes), steps: [{ name: 'Types', conclusion: 'failure', started_at: '2026-01-01T10:00:00Z', completed_at: '2026-01-01T10:00:05Z' }] }],
  };
  github[`/repos/${REPO}/actions/jobs/${id * 10}/logs`] = `2026-01-01T09:59:00.0000000Z Error: from an earlier step\n2026-01-01T10:00:01.0000000Z ${LOG}`;
  github[`/repos/${REPO}/commits/sha${id}`] = commit(`sha${id}`, ['apps/web/src/cart.ts', 'README.md']);
};

const incidents = () => db.incidents ?? [];
/** Checks GitHub, and waits for what that started. */
const check = async () => {
  await checkGithub(uid);
  await new Promise((resolve) => setTimeout(resolve, 30));
};

let told: any;
beforeEach(() => {
  jest.restoreAllMocks();
  uid = `user-${++users}`;
  db = { user_profiles: [{ id: uid, email: 'sam@test' }] };
  refused = false;
  calls = [];
  github = {
    '/user/installations': { installations: [] },
    '/user/repos': [{ full_name: REPO, name: 'shop', default_branch: 'main', pushed_at: ago(5) }, { full_name: 'sam/old', name: 'old', default_branch: 'main', pushed_at: ago(60 * 24 * 90) }],
    [`/repos/${REPO}/deployments`]: [],
    [`/repos/${REPO}/actions/runs`]: { workflow_runs: [] },
    [`/repos/${REPO}/branches/main`]: { commit: { sha: 'head' } },
  };
  jest.spyOn(axios, 'request').mockImplementation(async (config: any) => {
    const path = new URL(config.url).pathname;
    calls.push({ path, etag: config.headers['If-None-Match'] });
    const data = path in github ? github[path] : 404;
    const etag = crypto.createHash('md5').update(JSON.stringify(data)).digest('hex');
    if (typeof data === 'number') throw Object.assign(new Error(`HTTP ${data}`), { isAxiosError: true, response: { status: data, data: { message: 'Resource not accessible by integration' }, headers: {} } });
    if (config.headers['If-None-Match'] === etag) return { status: 304, headers: {}, data: '' } as any;
    return { status: 200, headers: { etag }, data: structuredClone(data) } as any;
  });
  told = jest.spyOn(auditEmitter, 'log').mockImplementation(() => undefined as any);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('watching GitHub', () => {
  it('finds a failed run, its cause, file, line and commit, and tells the owner once', async () => {
    failRun(1, 2);
    await check();
    await check();
    expect(incidents()).toHaveLength(1);
    expect(incidents()[0]).toMatchObject({
      status: 'ACTIVE', severity: 'critical', path: 'github - shop › Tests',
      diagnosis: "TypeScript: Type 'string' is not assignable to type 'number'.",
      metadata: {
        repo: REPO, sha: 'sha1', branch: 'main',
        diagnosis: { kind: 'type-error', file: 'apps/web/src/cart.ts', line: 4, step: 'build › Types', fileUrl: `https://github.com/${REPO}/blob/sha1/apps/web/src/cart.ts#L4` },
        commit: { sha: 'sha1', message: 'Round the total', author: 'sam', touchedFile: true },
      },
    });
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('names who changed the broken file last when the failing commit did not touch it', async () => {
    failRun(2, 2);
    github[`/repos/${REPO}/commits/sha2`] = commit('sha2', ['README.md']);
    github[`/repos/${REPO}/git/trees/sha2`] = { tree: [{ type: 'blob', path: 'apps/web/src/cart.ts' }] };
    github[`/repos/${REPO}/commits`] = [commit('older', [])];
    await check();
    expect(incidents()[0].metadata).toMatchObject({ commit: { touchedFile: false }, suspect: { sha: 'older' } });
  });

  it('closes the incident when a later run of the same branch works, and only then', async () => {
    failRun(3, 5);
    await check();
    github[`/repos/${REPO}/actions/runs`].workflow_runs.push(run(4, 'success', 3, { head_branch: 'other' }), run(5, 'success', 9));
    await check();
    expect(incidents()[0].status).toBe('ACTIVE');
    github[`/repos/${REPO}/actions/runs`].workflow_runs.push(run(6, 'success', 1));
    await check();
    expect(incidents()[0]).toMatchObject({ status: 'RESOLVED', metadata: { fixed: { sha: 'sha6', how: 'A later run worked.' }, diagnosis: { kind: 'type-error' } } });
  });

  it('stores a failure that was fixed before it was seen as closed, without a message', async () => {
    failRun(7, 9);
    github[`/repos/${REPO}/actions/runs`].workflow_runs.push(run(8, 'success', 1));
    await check();
    expect(incidents()[0].status).toBe('RESOLVED');
    expect(told).not.toHaveBeenCalled();
    // The history tells what it was, and stays closed
    expect(incidents()[0].metadata.diagnosis.kind).toBe('type-error');
    expect(incidents()[0].metadata.fixed.sha).toBe('sha8');
  });

  it('shows old open failures without calling them news', async () => {
    failRun(9, 60 * 48);
    await check();
    expect(incidents()[0].status).toBe('ACTIVE');
    expect(told).not.toHaveBeenCalled();
  });

  it('closes the incident of a branch that was deleted', async () => {
    failRun(10, 2, { head_branch: 'try-it', event: 'pull_request' });
    github[`/repos/${REPO}/branches/try-it`] = { commit: { sha: 'sha10' } };
    await check();
    expect(incidents()[0]).toMatchObject({ status: 'ACTIVE', severity: 'medium' });
    delete github[`/repos/${REPO}/branches/try-it`];
    await check();
    expect(incidents()[0]).toMatchObject({ status: 'RESOLVED', metadata: { fixed: { how: 'Its branch was deleted.' } } });
  });

  it('finds a failed Vercel preview, its branch, and says how to get the log', async () => {
    github[`/repos/${REPO}/deployments`] = [{ id: 1, ref: 'abc', sha: 'abc', environment: 'Preview', created_at: ago(3), creator: { login: 'vercel[bot]' } }];
    github[`/repos/${REPO}/deployments/1/statuses`] = [{ state: 'failure', description: 'Deployment has failed — run this Vercel CLI command: npx vercel inspect dpl_Abc123 --logs', created_at: ago(2), log_url: 'https://vercel.com/x' }];
    github[`/repos/${REPO}/commits/abc/branches-where-head`] = [{ name: 'try-it' }];
    github[`/repos/${REPO}/branches/try-it`] = { commit: { sha: 'abc' } };
    github[`/repos/${REPO}/commits/abc`] = commit('abc', ['src/cart.ts']);
    await check();
    expect(incidents()[0]).toMatchObject({
      id: `DEP-${uid}-dpl_Abc123`, error_message: 'Deployment failed: Deployment has failed',
      metadata: { branch: 'try-it', production: false, diagnosis: { kind: 'no-log' }, commit: { sha: 'abc' }, changedFiles: ['src/cart.ts'] },
    });
    expect(incidents()[0].diagnosis).toContain('connect your Vercel account');

    // The fix is pushed to the same branch
    github[`/repos/${REPO}/deployments`].unshift({ id: 2, ref: 'def', sha: 'def', environment: 'Preview', created_at: ago(1), creator: { login: 'vercel[bot]' } });
    github[`/repos/${REPO}/deployments/2/statuses`] = [{ state: 'success', created_at: ago(0) }];
    github[`/repos/${REPO}/branches/try-it`] = { commit: { sha: 'def' } };
    await check();
    expect(incidents()[0]).toMatchObject({ status: 'RESOLVED', metadata: { fixed: { sha: 'def' } } });
  });

  it('reads notes on the code when GitHub keeps the log back', async () => {
    failRun(11, 2);
    github[`/repos/${REPO}/actions/jobs/110/logs`] = 403;
    github[`/repos/${REPO}/check-runs/110/annotations`] = [{ path: 'src/cart.ts', start_line: 4, annotation_level: 'failure', message: "Type 'string' is not assignable to type 'number'." }];
    await check();
    expect(incidents()[0].metadata.diagnosis).toMatchObject({ file: 'apps/web/src/cart.ts', line: 4 });
  });

  it('says what it may not read, and still reads the rest', async () => {
    failRun(12, 2);
    github[`/repos/${REPO}/deployments`] = 403;
    await check();
    expect(incidents()).toHaveLength(1);
    expect(getWatch(uid)).toMatchObject({ repos: [REPO], refused: [{ repo: REPO, part: 'deployments' }] });
    expect(usersWatching('Sam/Shop')).toContain(uid);
  });

  it('asks only for what changed, and leaves quiet repositories alone', async () => {
    await check();
    calls = [];
    await check();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.etag)).toBe(true);
    expect(calls.some((call) => call.path.includes('sam/old'))).toBe(false);
  });

  it('checks once more when something happens during a check', async () => {
    const first = checkGithub(uid);
    failRun(13, 0);
    await Promise.all([first, checkGithub(uid)]);
    expect(incidents()).toHaveLength(1);
  });

  it('goes on after the database was away', async () => {
    failRun(14, 2);
    refused = true;
    await check();
    expect(getWatch(uid)?.error).toBeTruthy();
    refused = false;
    await check();
    expect(incidents()).toHaveLength(1);
  });
});

describe('watching a hosting account', () => {
  const failed = { id: 'dpl_1', serviceId: 's1', name: 'shop', state: 'ERROR', created: Date.now() - MINUTE, branch: 'main', repo: REPO, sha: 'abc', production: true };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

  it('reads the log of the account, and replaces what GitHub said about the same deployment', async () => {
    db.incidents = [{ id: `DEP-${uid}-dpl_1`, user_id: uid, connection_id: null, method: 'DEPLOY', status: 'ACTIVE', timestamp: ago(1), metadata: { runId: 'dpl_1' } }];
    github[`/repos/${REPO}/commits/abc`] = commit('abc', ['src/cart.ts']);
    logs.lines = ['Building', LOG];
    await syncDeployments(uid, 'c1', 'vercel', [failed]);
    await settle();
    expect(incidents()).toHaveLength(1);
    expect(incidents()[0]).toMatchObject({ id: 'DEP-c1-dpl_1', metadata: { diagnosis: { kind: 'type-error', file: 'src/cart.ts' } } });
    expect(told).not.toHaveBeenCalled();
  });

  it('tries again when the log is not there yet, and gives up after three times', async () => {
    logs.lines = new Error('The log is not ready.');
    for (let i = 0; i < 4; i++) {
      await syncDeployments(uid, 'c1', 'render', [{ ...failed, repo: null }]);
      await settle();
      expect(Boolean(incidents()[0].metadata.diagnosis)).toBe(i >= 2);
    }
    expect(incidents()[0].diagnosis).toBe('The log is not ready.');
  });

  it.each([
    ['set for another environment', [{ key: 'STRIPE_KEY', value: '', hidden: 'x', target: 'preview', targets: ['preview'] }], /^STRIPE_KEY is set for preview, but not for production\. Add STRIPE_KEY/],
    ['added since', [{ key: 'STRIPE_KEY', value: '', hidden: 'x', target: 'production', targets: ['production'] }], /^STRIPE_KEY is set there now\. If you added it after this deployment, deploy again\.$/],
    ['set nowhere', [], /^Add STRIPE_KEY/],
    ['not readable', new Error('no'), /^Add STRIPE_KEY/],
  ])('says where a missing variable is: %s', async (_, answer, advice) => {
    logs.lines = ['Error: Environment variable STRIPE_KEY is not set'];
    variables.answer = answer;
    await syncDeployments(uid, 'c1', 'vercel', [{ ...failed, repo: null }]);
    await settle();
    expect(incidents()[0]).toMatchObject({ metadata: { diagnosis: { kind: 'missing-variable' } }, suggested_fix: expect.stringMatching(advice) });
  });

  it('hides secrets of the log', async () => {
    logs.lines = ['DB_PASSWORD=hunter22222', 'TypeError: x is not a function', '    at src/cart.ts:4:1'];
    await syncDeployments(uid, 'c1', 'render', [{ ...failed, repo: null }]);
    await settle();
    expect(JSON.stringify(incidents()[0])).not.toContain('hunter');
  });

  it('closes the incident when the next deployment works', async () => {
    logs.lines = [LOG];
    await syncDeployments(uid, 'c1', 'render', [failed]);
    await syncDeployments(uid, 'c1', 'render', [{ ...failed, id: 'dpl_2', state: 'READY', created: Date.now() }, failed]);
    await settle();
    expect(incidents()).toEqual([expect.objectContaining({ status: 'RESOLVED', metadata: expect.objectContaining({ diagnosis: expect.anything(), fixed: expect.anything() }) })]);
  });
});

describe('matching the path of a log to the repository', () => {
  const files = ['apps/web/src/cart.ts', 'apps/api/src/index.ts', 'apps/web/src/index.ts', 'index.ts'];
  it.each([
    ['/vercel/path0/apps/web/src/cart.ts', 'apps/web/src/cart.ts'],
    ['src/cart.ts', 'apps/web/src/cart.ts'],
    ['./index.ts', 'index.ts'],
    ['src/index.ts', undefined],
    ['/app/nowhere.ts', undefined],
  ])('%s', (named, path) => expect(matchPath(named, files)).toBe(path));
});

describe('the app on GitHub', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const patched = () => (axios.request as any).mock.calls.map(([c]: any) => c).find((c: any) => c.method === 'patch');

  beforeEach(() => {
    process.env.GITHUB_APP_ID = '42';
    process.env.GITHUB_APP_PRIVATE_KEY = privateKey.replace(/\n/g, '\\n');
    process.env.RENDER_EXTERNAL_URL = 'https://api.test';
    github['/app'] = { name: 'ServX Lab', permissions: { metadata: 'read', contents: 'read' }, events: ['workflow_run'] };
    github['/app/hook/config'] = { url: '' };
  });

  it('says what is missing, and asks GitHub to report to this server', async () => {
    const status = await setUpGithubApp();
    expect(status).toMatchObject({ name: 'ServX Lab', missing: ['Actions', 'Deployments', 'Pull requests', 'Checks'], missingEvents: ['deployment_status'], instant: false });
    const [header, body, signature] = patched().headers.Authorization.slice(7).split('.');
    expect(crypto.verify('sha256', Buffer.from(`${header}.${body}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
    expect(patched().data).toEqual({ url: 'https://api.test/api/webhooks/github', secret: webhookSecret(), content_type: 'json' });
  });

  it('leaves the address alone when someone else uses it', async () => {
    github['/app/hook/config'] = { url: 'https://elsewhere.test/hook' };
    expect((await setUpGithubApp()).instant).toBe(false);
    expect(patched()).toBeUndefined();
  });

  it('goes on without the app key', async () => {
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    expect(await setUpGithubApp()).toMatchObject({ instant: false, problem: expect.stringContaining('GITHUB_APP_PRIVATE_KEY') });
  });

  it('knows which permissions an installation lacks', () => {
    expect(missingPermissions({ metadata: 'read', contents: 'write', actions: 'read', deployments: 'read', pull_requests: 'read' }).map((p) => p.key)).toEqual(['checks']);
  });
});
