import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

import type { HostingEnvVariable } from '@servx/types';

process.env.ENCRYPTION_KEY = 'a'.repeat(64);

type Row = Record<string, any>;
let vault: Row[] = [];

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((row: Row) => boolean)[] = [];
      const run = () => ({ data: (table === 'hosting_vault' ? vault : []).filter((row) => filters.every((f) => f(row))), error: null });
      const query: any = {
        select: () => query,
        eq: (k: string, v: unknown) => (filters.push((row) => row[k] === v), query),
        order: () => query,
        limit: () => query,
        single: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (done: any, fail: any) => Promise.resolve(run()).then(done, fail),
      };
      return query;
    },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({ cacheGet: async () => null, cacheSet: async () => undefined, cacheDelPattern: async () => undefined }));
jest.mock('../src/domains/automedic/hostingWatch', () => ({ syncDeployments: async () => 0 }));

import { encrypt } from '@servx/crypto';
import { PROVIDERS } from '../src/domains/hosting/providers';
import { comparePlaces, compareSettings, listPlaces, whereItIsSet } from '../src/domains/hosting/settings';

const account = (id: string, provider: string, user_id = 'me') => {
  const { iv, content } = encrypt(JSON.stringify({ token: `key-of-${id}` }));
  return { id, provider, user_id, alias: 'Acme', encrypted_config: content, iv };
};

/** Answers like the provider would. A number is an HTTP status. */
function provider(answer: (path: string, params: Row, body: any) => unknown) {
  const requests: string[] = [];
  jest.spyOn(axios, 'request').mockImplementation(async (config: any) => {
    const { pathname } = new URL(config.url);
    requests.push(pathname);
    const data = answer(pathname, config.params ?? {}, config.data);
    if (typeof data !== 'number') return { data } as any;
    throw Object.assign(new Error(`Request failed with status code ${data}`), { isAxiosError: true, response: { status: data, data: {} } });
  });
  return requests;
}

beforeEach(() => {
  vault = [];
  jest.restoreAllMocks();
});

const compare = (left: Record<string, string> | HostingEnvVariable[], right: Record<string, string> | HostingEnvVariable[], environments = ['', '']) => {
  const list = (from: typeof left) => (Array.isArray(from) ? from : Object.entries(from).map(([key, value]) => ({ key, value })));
  return compareSettings({ variables: list(left), environment: environments[0] }, { variables: list(right), environment: environments[1] });
};

describe('comparing two places', () => {
  it('finds what is missing and what differs, the important first', () => {
    const { rows } = compare({ A: '1', B: '1', C: '1' }, { B: '1', C: '2', D: '1' });
    expect(rows.map((r) => [r.key, r.state, r.missingIn])).toEqual([
      ['A', 'missing', 'right'], ['D', 'missing', 'left'], ['C', 'different', undefined], ['B', 'same', undefined],
    ]);
  });

  it.each([
    ['value', '', 'empty', 'right'],
    ['  ', 'value', 'empty', 'left'],
    ['value\n', 'value', 'spaces', 'left'],
    ['value', '"value"', 'quotes', 'right'],
    ['https://a.test', 'https://a.test/', 'slash', 'right'],
  ])('says why %j and %j are not the same', (left, right, kind, side) => {
    expect(compare({ A: left }, { A: right }).rows).toEqual([{ key: 'A', state: 'different', notes: [{ kind, side }] }]);
  });

  it('recognises a variable under another name, but not by a short value', () => {
    const { rows } = compare({ STRIPE_KEY: 'sk_abcdefgh', FLAG: 'true' }, { STRIPE_SECRET: 'sk_abcdefgh', OTHER: 'true' });
    expect(Object.fromEntries(rows.map((r) => [r.key, r.notes]))).toEqual({
      STRIPE_KEY: [{ kind: 'renamed', side: 'right', name: 'STRIPE_SECRET' }],
      STRIPE_SECRET: [{ kind: 'renamed', side: 'left', name: 'STRIPE_KEY' }],
      FLAG: [],
      OTHER: [],
    });
  });

  it.each([
    ['http://localhost:3000', true],
    ['postgres://me:secret@127.0.0.1:5432/app', true],
    ['http://localhost', true],
    ['https://localhost.example.com', false],
    ['127.0.0.1', false], // an address to listen on
    ['https://example.com/?next=localhost', false],
  ])('tells %s from an address others can reach', (value, local) => {
    const { rows } = compare({ URL: value }, { URL: value });
    expect(rows[0].state).toBe('same');
    expect(rows[0].notes).toEqual(local ? [{ kind: 'localhost', side: 'left' }, { kind: 'localhost', side: 'right' }] : []);
  });

  const on = (key: string, targets: string[], more: Partial<HostingEnvVariable> = {}): HostingEnvVariable => ({ key, value: 'x', targets, ...more });

  it('looks at one environment, where localhost is fine for development', () => {
    const variables = [on('BOTH', ['production', 'development'], { value: 'http://localhost:1' }), on('DEV', ['development']), on('PREVIEW', ['preview'])];
    const { rows } = compare(variables, variables, ['production', 'development']);
    expect(rows).toEqual([
      { key: 'DEV', state: 'missing', missingIn: 'left', notes: [] },
      { key: 'BOTH', state: 'same', notes: [{ kind: 'localhost', side: 'left' }] },
    ]);
  });

  it('does not take the value of one branch for the whole environment', () => {
    const variables = [on('KEY', ['production']), on('KEY', ['preview'], { branch: 'next' })];
    expect(compare(variables, variables, ['production', 'preview']).rows).toEqual([
      { key: 'KEY', state: 'missing', missingIn: 'right', notes: [{ kind: 'branch', side: 'right', name: 'next' }] },
    ]);
  });

  it('knows a hidden value only when both use the same entry', () => {
    const secret = (id: string) => ({ value: '', hidden: 'Sensitive', id });
    const { rows } = compare(
      [{ key: 'SHARED', ...secret('1') }, { key: 'OWN', ...secret('2') }, { key: 'HALF', ...secret('3') }, { key: 'EMPTY', ...secret('4') }],
      [{ key: 'SHARED', ...secret('1') }, { key: 'OWN', ...secret('5') }, { key: 'HALF', value: 'seen' }, { key: 'EMPTY', value: '' }],
    );
    expect(Object.fromEntries(rows.map((r) => [r.key, [r.state, ...r.notes]]))).toEqual({
      SHARED: ['same'],
      OWN: ['hidden', { kind: 'hidden', side: undefined }],
      HALF: ['hidden', { kind: 'hidden', side: 'left' }],
      EMPTY: ['different', { kind: 'empty', side: 'right' }],
    });
  });

  it('leaves out what the provider sets, unless the user set it on one side', () => {
    const auto = { value: 'a', auto: true };
    const { rows, leftOut } = compare([{ key: 'ID', ...auto }, { key: 'URL', ...auto }, { key: 'ONE', ...auto }], [{ key: 'ID', ...auto }, { key: 'URL', value: 'b' }]);
    expect(leftOut).toBe(2);
    expect(rows).toEqual([{ key: 'URL', state: 'different', notes: [] }]);
  });
});

const groups: Row = {
  g1: { id: 'g1', name: 'old', createdAt: '2026-01-01T00:00:00Z', serviceLinks: [{ id: 's1' }], envVars: [{ key: 'LOG', value: 'old' }, { key: 'OWN', value: 'group' }] },
  g2: { id: 'g2', name: 'new', createdAt: '2026-02-01T00:00:00Z', serviceLinks: [{ id: 's1' }], envVars: [{ key: 'LOG', value: 'new' }] },
  g3: { id: 'g3', name: 'other', createdAt: '2026-03-01T00:00:00Z', serviceLinks: [{ id: 's9' }], envVars: [{ key: 'NOT_MINE', value: 'x' }] },
};
const onRender = (path: string) => {
  if (path === '/v1/services/s1/env-vars') return [{ envVar: { key: 'OWN', value: 'service' }, cursor: '1' }];
  if (path === '/v1/services/s2/env-vars') return [{ envVar: { key: 'LOG', value: 'new' }, cursor: '1' }];
  if (path === '/v1/env-groups') return Object.values(groups).map(({ envVars, ...envGroup }) => ({ envGroup, cursor: envGroup.id }));
  if (path.startsWith('/v1/env-groups/')) return groups[path.split('/')[3]];
  if (path === '/v1/services') return ['shop', 'shop-staging'].map((name, i) => ({ service: { id: `s${i + 1}`, name }, cursor: `${i}` }));
  return [];
};

describe('what a service really gets', () => {
  it('on Render: its own, then the newest linked group', async () => {
    provider(onRender);
    const { variables, notice } = await PROVIDERS.render.variables!('t', 's1');
    expect(notice).toBeUndefined();
    expect(variables.map((v) => [v.key, v.value, v.from])).toEqual([
      ['OWN', 'service', undefined], ['LOG', 'new', 'from the group new'], ['LOG', 'old', 'from the group old'], ['OWN', 'group', 'from the group old'],
    ]);
    // Both get the same LOG, whatever older group also has one
    const { rows } = compareSettings({ variables, environment: '' }, { variables: [{ key: 'LOG', value: 'new' }], environment: '' });
    expect(rows).toEqual([{ key: 'OWN', state: 'missing', missingIn: 'right', notes: [] }, { key: 'LOG', state: 'same', notes: [] }]);
  });

  it.each([['the list', '/v1/env-groups', 403], ['a group', '/v1/env-groups/g1', 403], ['its values', '/v1/env-groups/g1', { id: 'g1' }]])('on Render: says when %s could not be read', async (_, refused, answer) => {
    provider((path) => (path === refused ? answer : onRender(path)));
    const { variables, notice } = await PROVIDERS.render.variables!('t', 's1');
    expect(variables[0].key).toBe('OWN');
    expect(notice).toContain('groups');
  });

  const railwayAnswer = (names: unknown) => (_: string, __: Row, { query }: any) =>
    query.includes('isSealed') ? names : { data: { variables: { PORT: '1', RAILWAY_SERVICE_ID: 'x', RAILWAY_RUN_UID: '0', DB: '****' } } };

  it('on Railway: tells sealed ones and its own from the user’s', async () => {
    const node = (name: string, isSealed = false, serviceId = 's') => ({ node: { name, isSealed, serviceId } });
    provider(railwayAnswer({ data: { environment: { variables: { pageInfo: {}, edges: [node('PORT'), node('RAILWAY_RUN_UID'), node('DB', true), node('KEY', true), node('ELSEWHERE', true, 'other')] } } } }));
    const { variables, notice } = await PROVIDERS.railway.variables!('t', 'p:e:s');
    expect(notice).toBeUndefined();
    expect(variables.map((v) => [v.key, !!v.auto, !!v.hidden])).toEqual([
      ['PORT', false, false], ['RAILWAY_SERVICE_ID', true, false], ['RAILWAY_RUN_UID', false, false], ['DB', false, true], ['KEY', false, true],
    ]);
  });

  it('on Railway: says when sealed ones are not known', async () => {
    provider(railwayAnswer({ data: null, errors: [{ message: 'Problem processing request' }] }));
    expect((await PROVIDERS.railway.variables!('t', 'p:e:s')).notice).toContain('sealed');
  });
});

const onVercel = (plan = 'pro', shared: unknown = { data: [{ id: 's1', key: 'TEAM', type: 'encrypted', target: ['production'], applyToAllCustomEnvironments: true }, { id: 's2', key: 'OWN', type: 'plain', value: 'team', target: ['production'] }] }) =>
  (path: string, { teamId, projectId }: Row) => {
    if (path === '/v2/user') return { user: { username: 'sam' } };
    if (path === '/v2/teams') return { teams: [{ id: 't', slug: 'acme', name: 'Acme', billing: { plan } }] };
    if (teamId !== 't') return 404;
    if (path === '/v9/projects/p') return { id: 'p', customEnvironments: [{ id: 'env_1', slug: 'staging' }] };
    if (path === '/v10/projects') return { projects: [{ id: 'p', name: 'shop', customEnvironments: [{ id: 'env_1', slug: 'staging' }] }] };
    if (path === '/v10/projects/p/env') {
      return { envs: [
        { id: '1', key: 'OWN', type: 'plain', value: 'project', target: ['production'] },
        { id: '2', key: 'KEY', type: 'encrypted', value: 'ciphertext', target: ['production', 'preview'] },
        { id: '3', key: 'STAGE', type: 'plain', value: 'x', target: [], customEnvironmentIds: ['env_1'] },
        { id: '4', key: 'SECRET', type: 'sensitive', target: ['preview'] },
      ] };
    }
    if (path === '/v1/projects/p/env/2') return { value: 'readable', decrypted: true };
    if (path === '/v1/env') return projectId === 'p' ? shared : 400;
    if (path === '/v1/env/s1') return { value: 'of the team', decrypted: true };
    if (path === '/v7/deployments') return { deployments: [] };
    return 404;
  };

describe('Vercel', () => {
  const place = (environment: string) => ({ provider: 'vercel', connectionId: 'v', serviceId: 'p', environment });
  beforeEach(() => void (vault = [account('v', 'Vercel')]));

  it('counts what the team shares, after what the project sets itself', async () => {
    provider(onVercel());
    const { variables, notice } = await PROVIDERS.vercel.variables!('t', 'p');
    expect(notice).toBeUndefined();
    expect(variables.map((v) => [v.key, v.value, v.target, v.from])).toEqual([
      ['OWN', 'project', 'production', undefined], ['KEY', 'readable', 'production, preview', undefined], ['STAGE', 'x', 'staging', undefined], ['SECRET', '', 'preview', undefined],
      ['TEAM', 'of the team', 'production, staging', 'shared by the team'], ['OWN', 'team', 'production', 'shared by the team'],
    ]);
  });

  it('says when the shared ones cannot be read, except on the plan without them', async () => {
    provider(onVercel('pro', 403));
    expect((await PROVIDERS.vercel.variables!('t', 'p')).notice).toContain('shares');
    const requests = provider(onVercel('hobby', 403));
    expect((await PROVIDERS.vercel.variables!('t', 'p')).notice).toBeUndefined();
    expect(requests).not.toContain('/v1/env');
  });

  it('compares two environments of a project with one reading, and answers without values', async () => {
    const requests = provider(onVercel());
    const answer = await comparePlaces('me', place('production'), place('preview'));
    expect(answer.rows.map((r) => [r.key, r.state, r.missingIn])).toEqual([['OWN', 'missing', 'right'], ['SECRET', 'missing', 'left'], ['TEAM', 'missing', 'right'], ['KEY', 'same', undefined]]);
    expect(requests.filter((path) => path === '/v10/projects/p/env')).toHaveLength(2); // one for each scope of the key
    expect(JSON.stringify(answer)).not.toMatch(/readable|of the team|project|ciphertext/);
  });

  it('lists each environment as a place, also the ones the user made', async () => {
    provider(onVercel());
    const { places, unread } = await listPlaces('me');
    expect(unread).toEqual([]);
    expect(places.map((p) => [p.name, p.environmentName, p.environment, p.account])).toEqual([
      ['shop', 'Production', 'production', 'Vercel · Acme'], ['shop', 'Preview', 'preview', 'Vercel · Acme'], ['shop', 'Development', 'development', 'Vercel · Acme'], ['shop', 'staging', 'env_1', 'Vercel · Acme'],
    ]);
  });

  it('asks for an environment, and for two different places', async () => {
    provider(onVercel());
    await expect(comparePlaces('me', place(''), place('preview'))).rejects.toThrow('Choose an environment');
    await expect(comparePlaces('me', place('preview'), place('preview'))).rejects.toThrow('two different places');
  });
});

describe('between accounts', () => {
  const render = (serviceId: string, connectionId = 'r') => ({ provider: 'render', connectionId, serviceId, environment: '' });

  it('compares Vercel with Render', async () => {
    vault = [account('v', 'Vercel'), account('r', 'Render')];
    provider((path, params, body) => (path.startsWith('/v1/services') || path.startsWith('/v1/env-groups') ? onRender(path) : onVercel()(path, params)));
    const { rows } = await comparePlaces('me', { provider: 'vercel', connectionId: 'v', serviceId: 'p', environment: 'production' }, render('s1'));
    expect(rows.map((r) => [r.key, r.state, r.missingIn])).toEqual([['KEY', 'missing', 'right'], ['LOG', 'missing', 'left'], ['TEAM', 'missing', 'right'], ['OWN', 'different', undefined]]);
  });

  it('refuses an account of somebody else on either side, and asks its provider nothing', async () => {
    vault = [account('r', 'Render'), account('theirs', 'Render', 'other')];
    const requests = provider(onRender);
    await expect(comparePlaces('me', render('s1', 'theirs'), render('s2', 'theirs'))).rejects.toThrow('not connected');
    expect(requests).toEqual([]);
    await expect(comparePlaces('me', render('s1'), render('s2', 'theirs'))).rejects.toThrow('not connected');
    expect((await listPlaces('me')).places.every((p) => p.connectionId === 'r')).toBe(true);
  });

  it('refuses providers that keep variables to themselves, and unknown ones', async () => {
    vault = [account('f', 'Fly.io')];
    await expect(comparePlaces('me', { ...render('a', 'f'), provider: 'fly' }, render('b', 'f'))).rejects.toThrow('does not offer');
    await expect(comparePlaces('me', { ...render('a', 'f'), provider: 'constructor' }, render('b', 'f'))).rejects.toThrow('Unknown');
  });

  it('names accounts that cannot be read', async () => {
    vault = [account('r', 'Render')];
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    provider(() => 401);
    expect(await listPlaces('me')).toEqual({ places: [], unread: ['Render · Acme'] });
  });
});

describe('where a missing variable is set', () => {
  const vercel = { provider: 'vercel', connectionId: 'v', serviceId: 'p' };
  const ask = async (name: string, production = true, branch = 'main') => whereItIsSet('me', vercel, production, branch, name);
  beforeEach(() => void (vault = [account('v', 'Vercel'), account('r', 'Render')]));

  it('names the environment that has it, without reading values', async () => {
    const requests = provider(onVercel());
    expect(await ask('SECRET')).toEqual({ here: false, text: 'SECRET is set for preview, but not for production.' });
    expect(await ask('STAGE')).toEqual({ here: false, text: 'STAGE is set for staging, but not for production.' });
    expect(await ask('KEY')).toMatchObject({ here: true, text: expect.stringContaining('is set there now') });
    expect(await ask('NOWHERE')).toBeNull();
    expect(requests.some((path) => /\/env\/[^/]+$/.test(path))).toBe(false);
  });

  it('names another service of the account', async () => {
    provider(onRender);
    const place = { provider: 'render', connectionId: 'r' };
    expect(await whereItIsSet('me', { ...place, serviceId: 's2' }, true, null, 'OWN')).toEqual({ here: false, text: 'OWN is set in shop, but not here.' });
    expect(await whereItIsSet('me', { ...place, serviceId: 's2' }, true, null, 'NOT_MINE')).toBeNull();
  });

  it('notices one that is there and empty', async () => {
    provider((path) => (path === '/v1/services/s1/env-vars' ? [{ envVar: { key: 'OWN', value: '' }, cursor: '1' }] : onRender(path)));
    expect(await whereItIsSet('me', { provider: 'render', connectionId: 'r', serviceId: 's1' }, true, null, 'OWN')).toMatchObject({ here: true, text: expect.stringContaining('empty') });
  });
});
