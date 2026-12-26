import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
let provider = 'Render';
jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      const asked: Record<string, unknown> = {};
      const query: any = {
        select: () => query,
        eq: (key: string, value: unknown) => ((asked[key] = value), query),
        maybeSingle: async () => ({
          data: asked.id === ACCOUNT && asked.user_id === 'sam' ? { provider, encrypted_config: JSON.stringify({ token: 'key' }) } : null,
          error: null,
        }),
      };
      return query;
    },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({ cacheDelPattern: async () => undefined }));

import { followRollback, listVersions, startRollback } from '../src/domains/hosting/rollback';

let requests: { method: string; path: string; params: any; body: any }[] = [];
/** Answers each request of a provider; a number is an HTTP error. */
function answer(from: (request: { method: string; path: string; params: any; body: any }) => unknown) {
  requests = [];
  jest.spyOn(axios, 'request').mockImplementation(async (config: any) => {
    const request = { method: config.method ?? 'GET', path: new URL(config.url).pathname, params: config.params ?? {}, body: config.data };
    requests.push(request);
    const data = from(request);
    if (typeof data !== 'number') return { data } as any;
    throw Object.assign(new Error('failed'), { isAxiosError: true, response: { status: data, data: { message: 'no' } } });
  });
}
const changes = () => requests.filter((r) => r.method !== 'GET' && !/query/.test(r.body?.query ?? '')).map((r) => `${r.path} ${JSON.stringify(r.body ?? r.params)}`);
const list = (service = 's1') => listVersions('sam', ACCOUNT, service);
const start = (version: string, service = 's1') => startRollback('sam', ACCOUNT, service, version, 'Shop');
const day = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString();

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('whose account it is', () => {
  it('is only for the owner, and asks no provider for others', async () => {
    provider = 'Render';
    answer(() => ({}));
    await expect(listVersions('bob', ACCOUNT, 's1')).rejects.toMatchObject({ statusCode: 404 });
    await expect(startRollback('bob', ACCOUNT, 's1', 'd1', '')).rejects.toMatchObject({ statusCode: 404 });
    await expect(followRollback('bob', ACCOUNT, 's1', 'd1', 'x')).rejects.toMatchObject({ statusCode: 404 });
    await expect(listVersions('sam', 'nonsense', 's1')).rejects.toMatchObject({ statusCode: 404 });
    expect(requests).toEqual([]);
  });

  it('says so when a provider has no way back', async () => {
    provider = 'Fly.io';
    await expect(list()).rejects.toThrow('Fly.io does not let other tools');
  });
});

describe('Render', () => {
  const deploys = [
    { id: 'd4', status: 'build_failed', createdAt: day(4) },
    { id: 'd3', status: 'live', createdAt: day(3), commit: { id: 'ccc', message: 'Cart\n\nmore' } },
    { id: 'd2', status: 'deactivated', createdAt: day(2), image: { ref: 'shop:2' } },
  ];
  const account = (autoDeploy = 'yes') => ({ method, path }: any) =>
    method === 'POST' ? { id: 'd5' } : path.endsWith('/deploys') ? deploys.map((deploy) => ({ deploy })) : path.endsWith('/d5') ? { status: 'update_failed' } : { autoDeploy };
  beforeEach(() => { provider = 'Render'; });

  it('offers what worked', async () => {
    answer(account());
    const { versions, held, deploying } = await list();
    expect(versions).toMatchObject([{ id: 'd3', commit: 'Cart', online: true }, { id: 'd2', commit: 'shop:2', online: false }]);
    expect([held, deploying]).toEqual([undefined, false]);
    answer(account('no'));
    expect((await list()).held).toContain('switched off');
  });

  it('starts a version, and refuses the one online, a failed one and an unknown one', async () => {
    answer(account());
    for (const id of ['d3', 'd4', 'd9']) await expect(start(id)).rejects.toThrow();
    expect(changes()).toEqual([]);
    expect(await start('d2')).toBe('d5');
    expect(changes()).toEqual(['/v1/services/s1/rollback {"deployId":"d2"}']);
  });

  it('starts one at a time', async () => {
    answer(account());
    const both = await Promise.allSettled([start('d2'), start('d2')]);
    expect(both.map((b) => b.status)).toEqual(['fulfilled', 'rejected']);
    await expect(start('d2')).resolves.toBe('d5'); // free again
  });

  it('says why a version did not start', async () => {
    answer(account());
    expect(await followRollback('sam', ACCOUNT, 's1', 'd2', 'd5')).toEqual({ state: 'failed', error: 'The new version did not start' });
  });
});

describe('Vercel', () => {
  let online = 'v2';
  let last: any = null;
  const deployment = (n: number, isRollbackCandidate: boolean) => ({ uid: `v${n}`, readyState: 'READY', created: Date.parse(day(n)), isRollbackCandidate });
  const account = ({ path, params }: any) => {
    if (path === '/v2/user') return { user: { username: 'sam' } };
    if (path === '/v2/teams') return { teams: [{ id: 't1' }, { id: 't2' }] };
    if (params.teamId !== 't2') return 404;
    if (path === '/v9/projects/p') return { targets: { production: { id: 'old', alias: ['shop-git-main-acme.vercel.app', 'shop.vercel.app'] } }, lastAliasRequest: params.rollbackInfo ? last : null };
    if (path === '/v13/deployments/shop.vercel.app') return { id: online };
    if (path === '/v7/deployments') return { deployments: [deployment(3, false), deployment(2, true), deployment(1, true), deployment(0, false)] };
    return {};
  };
  beforeEach(() => { provider = 'Vercel'; online = 'v2'; last = null; });

  it('asks the address what is online, and offers no version the plan excludes', async () => {
    answer(account);
    const { versions, held } = await list('p');
    expect(versions.map((v) => [v.id, v.online, !!v.refused])).toEqual([['v3', false, false], ['v2', true, false], ['v1', false, false], ['v0', false, true]]);
    expect(held).toBeUndefined();
    expect(requests.find((r) => r.path === '/v7/deployments')!.params).toMatchObject({ target: 'production', projectId: 'p' });
  });

  it('goes back with a rollback, and forward with a promotion, which ends the hold', async () => {
    answer(account);
    await start('v1', 'p');
    await start('v3', 'p');
    expect(changes()).toEqual(['/v1/projects/p/rollback/v1 {"teamId":"t2"}', '/v10/projects/p/promote/v3 {"teamId":"t2"}']);
    await expect(start('v0', 'p')).rejects.toThrow('free plan');
  });

  it('says that new deployments wait after going back', async () => {
    answer(account);
    [online, last] = ['v1', { type: 'rollback', jobStatus: 'succeeded', toDeploymentId: 'v1' }];
    expect((await list('p')).held).toContain('keeps new deployments offline');
  });

  it.each([['pending', 'v1', 'running'], ['succeeded', 'v1', 'done'], ['failed', 'v1', 'failed'], ['succeeded', 'v9', 'running']])('follows a job that is %s for %s', async (jobStatus, toDeploymentId, state) => {
    answer(account);
    last = { type: 'rollback', jobStatus, toDeploymentId };
    expect((await followRollback('sam', ACCOUNT, 'p', 'v1', 'v1')).state).toBe(state);
  });
});

describe('Railway', () => {
  const node = (id: string, status: string, canRollback = true) => ({ node: { id, status, canRollback, createdAt: day(1) } });
  let edges = [node('r3', 'FAILED'), node('r2', 'SUCCESS'), node('r1', 'REMOVED'), node('r0', 'REMOVED', false)];
  const account = ({ body }: any) => ({ data: /mutation/.test(body.query) ? { deploymentRollback: true } : { deployments: { edges } } });
  beforeEach(() => { provider = 'Railway'; });

  it('offers what it still keeps, and follows the deployment that comes next', async () => {
    answer(account);
    expect((await list('p:e:s')).versions.map((v) => [v.id, v.online, !!v.refused])).toEqual([['r2', true, false], ['r1', false, false], ['r0', false, true]]);
    const ref = await start('r1', 'p:e:s');
    expect(ref).toBe('r3');
    const follow = () => followRollback('sam', ACCOUNT, 'p:e:s', 'r1', ref);
    expect((await follow()).state).toBe('running');
    edges = [node('r4', 'DEPLOYING'), ...edges];
    expect((await follow()).state).toBe('running');
    edges[0] = node('r4', 'CRASHED');
    expect(await follow()).toEqual({ state: 'failed', error: 'The version crashed after it started.' });
    edges[0] = node('r4', 'SUCCESS');
    expect((await follow()).state).toBe('done');
  });
});

describe('DigitalOcean', () => {
  let valid = true;
  const account = ({ method, path }: any) => {
    if (path.endsWith('/validate')) return valid ? { valid } : { valid, error: { message: 'past the limit' } };
    if (method === 'POST') return { deployment: { id: 'o3' } };
    if (path.endsWith('/deployments')) return { deployments: [{ id: 'o2', phase: 'ACTIVE' }, { id: 'o1', phase: 'SUPERSEDED' }, { id: 'o0', phase: 'ERROR' }] };
    return { app: { active_deployment: { id: 'o2' } } };
  };
  beforeEach(() => { provider = 'DigitalOcean'; valid = true; });

  it('checks first, and does not hold the app on the old version', async () => {
    answer(account);
    expect((await list('app')).versions.map((v) => v.id)).toEqual(['o2', 'o1']);
    expect(await start('o1', 'app')).toBe('o3');
    expect(changes()).toEqual(['/v2/apps/app/rollback/validate', '/v2/apps/app/rollback'].map((path) => `${path} {"deployment_id":"o1","skip_pin":true}`));
  });

  it('changes nothing when the check says no, and has no versions of a droplet', async () => {
    valid = false;
    answer(account);
    await expect(start('o1', 'app')).rejects.toThrow('past the limit');
    expect(changes()).toHaveLength(1);
    await expect(list('12345')).rejects.toThrow('droplet');
  });
});
