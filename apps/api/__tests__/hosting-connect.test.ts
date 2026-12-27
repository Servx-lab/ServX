import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

process.env.ENCRYPTION_KEY = 'a'.repeat(64);

type Row = Record<string, any>;
let vault: Row[] = [];
let incidents: Row[] = [];

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const rows = table === 'hosting_vault' ? vault : table === 'incidents' ? incidents : [{ id: 'me', email: 'me@test' }];
      const filters: ((row: Row) => boolean)[] = [];
      let answer: Row[] | null = null;
      let newestFirst = false;
      let range: [number, number] = [0, Infinity];
      const run = () => {
        const data = answer ?? rows.filter((row) => filters.every((f) => f(row)));
        const sorted = newestFirst ? [...data].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1)) : data;
        return { data: sorted.slice(range[0], range[1] + 1), error: null };
      };
      const query: any = {
        select: () => query,
        eq: (k: string, v: unknown) => (filters.push((row) => row[k] === v), query),
        in: (k: string, v: unknown[]) => (filters.push((row) => v.includes(row[k])), query),
        order: () => ((newestFirst = table === 'incidents'), query),
        range: (from: number, to: number) => ((range = [from, to]), query),
        insert: ([row]: Row[]) => (rows.push((answer = [{ id: `c${rows.length}`, created_at: 'now', ...row }])[0]), query),
        upsert: (added: Row[]) => (rows.push(...(answer = added.filter((a) => !rows.some((row) => row.id === a.id)))), query),
        delete: () => ({
          in: async (_: string, ids: string[]) => void (incidents = incidents.filter((row) => !ids.includes(row.id))),
          eq: (k: string, v: unknown) => query.eq(k, v),
        }),
        single: async () => ({ data: run().data[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (resolve: (result: unknown) => void) => resolve(run()),
      };
      return query;
    },
  },
}));
jest.mock('../src/domains/automedic/investigate', () => ({ investigate: async () => undefined }));
jest.mock('../src/core/services/redisCache', () => ({
  cacheGet: async () => null,
  cacheSet: async () => undefined,
  cacheDelPattern: async () => undefined,
}));

import { deleteHostingToken, getHostingProviderStatus, saveHostingToken } from '../src/domains/connections/service';
import { syncDeployments } from '../src/domains/automedic/hostingWatch';
import { auditEmitter } from '../src/domains/operations/auditEmitter';
import { flyAuthorization } from '../src/domains/hosting/providers/fly';
import { PROVIDERS } from '../src/domains/hosting/providers';

/** Answers each request to a provider from `answer`; a number is an HTTP error. */
function provider(answer: (path: string, params: Row, body?: any) => unknown) {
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
const renderAccount = (path: string) => (path === '/v1/owners' ? [{ owner: { name: 'Acme', email: 'a@test' } }] : []);
const connect = (key: string, token = 'token', alias?: string) => saveHostingToken('me', 'me@test', key, key, alias, token);

beforeEach(() => {
  vault = [];
  incidents = [];
  jest.restoreAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('connecting a hosting account', () => {
  it.each(['railway', 'fly'])('refuses a %s key the provider rejects with a 200', async (key) => {
    provider(() => ({ data: null, errors: [{ message: 'Not Authorized' }] }));
    await expect(connect(key)).rejects.toThrow('did not accept this API key');
    expect(vault).toEqual([]);
  });

  it.each([[401, 'did not accept'], [429, 'limiting requests'], [503, 'did not answer']])('stores nothing when the provider answers %i', async (status, message) => {
    provider(() => status);
    await expect(connect('render')).rejects.toThrow(message);
    expect(vault).toEqual([]);
  });

  it('names accounts after their owner, and tells a second one apart', async () => {
    provider(renderAccount);
    await connect('render', 'one');
    await connect('render', 'two');
    expect(vault.map((row) => row.alias)).toEqual(['Acme', 'Acme 2']);
    await expect(connect('render', 'one')).rejects.toThrow('already connected as "Acme"');
    await expect(connect('render', 'three', 'Acme')).rejects.toThrow('Choose another name');
  });

  it('sends each kind of Fly.io key with its own scheme', () => {
    expect(flyAuthorization('FlyV1 fm2_abc,fm2_def')).toBe('FlyV1 fm2_abc,fm2_def');
    expect(flyAuthorization('fm2_abc')).toBe('FlyV1 fm2_abc');
    expect(flyAuthorization('old-token')).toBe('Bearer old-token');
  });
});

describe('disconnecting a hosting account', () => {
  it('does not claim to have deleted an account that is not there', async () => {
    vault = [{ id: 'c1', user_id: 'owner', provider: 'Render' }];
    await expect(deleteHostingToken('teammate', 'render')).rejects.toThrow('This Render account is not connected.');
  });
});

describe('reading Render', () => {
  const deploys: Record<string, string[]> = {
    s0: ['update_failed', 'live'], // the version before stays online
    s1: ['build_failed'],
    s2: ['build_in_progress', 'live'],
    s3: ['deactivated', 'live'],
  };
  const answer = (path: string, params: Row) => {
    const service = /services\/(s\d+)\/deploys/.exec(path)?.[1];
    if (service) return (deploys[service] ?? ['live']).filter((s) => !params.status || s === params.status).map((status, i) => ({ deploy: { id: `${service}-${i}`, status } }));
    if (path.endsWith('/env-vars') || path === '/v1/services') {
      const start = params.cursor ? Number(params.cursor) + 1 : 0;
      return Array.from({ length: Math.min(100, 130 - start) }, (_, i) => ({
        cursor: String(start + i), service: { id: `s${start + i}`, name: `s${start + i}` }, envVar: { key: `K${start + i}`, value: 'v' },
      }));
    }
    return [];
  };

  it('reads past the first page', async () => {
    provider(answer);
    expect((await PROVIDERS.render.overview('t')).services).toHaveLength(130);
    expect((await PROVIDERS.render.variables!('t', 's0')).variables).toHaveLength(130);
  });

  it('takes the state of a service from its deploys', async () => {
    provider(answer);
    const { services, deployments } = await PROVIDERS.render.overview('t');
    expect(services.slice(0, 4).map((s) => s.status)).toEqual(['live', 'failed', 'deploying', 'live']);
    expect(deployments.find((d) => d.id === 's3-0')?.state).toBe('READY');
    expect(deployments.find((d) => d.id === 's0-0')).toMatchObject({ state: 'ERROR', error: 'The new version did not start' });
  });
});

describe('reading Vercel', () => {
  const project = (id: string) => ({ id, name: id, targets: { production: { readyState: 'READY', alias: [`${id}.vercel.app`, `${id}.com`] } } });
  const answer = (path: string, { teamId }: Row) => {
    if (path === '/v2/user') return { user: { username: 'sam' } };
    if (path === '/v2/teams') return { teams: [{ id: 'a', slug: 'acme', name: 'Acme' }, { id: 'b', slug: 'closed', name: 'Closed' }] };
    if (teamId === 'b') return 403;
    if (path === '/v10/projects') return { projects: teamId ? [project('shop')] : [project('shop'), project('mine')] };
    if (path === '/v7/deployments') return { deployments: [] };
    if (path.startsWith('/v10/') && teamId === 'a') {
      return { envs: [{ id: '1', key: 'URL', type: 'encrypted', value: 'ciphertext' }, { id: '2', key: 'SECRET', type: 'sensitive', value: '' }, { id: '3', key: 'NAME', type: 'plain', value: 'x' }] };
    }
    if (path === '/v1/projects/shop/env/1' && teamId === 'a') return { value: 'readable', decrypted: true };
    return 404;
  };

  it('covers every team once, and says which it could not read', async () => {
    provider(answer);
    const { services, notice } = await PROVIDERS.vercel.overview('t');
    expect(services.map((s) => [s.name, s.url, s.consoleUrl])).toEqual([
      ['shop', 'https://shop.com', 'https://vercel.com/acme/shop'],
      ['mine', 'https://mine.com', 'https://vercel.com/sam/mine'],
    ]);
    expect(notice).toContain('Closed');
  });

  it('shows readable values, never the encrypted ones', async () => {
    provider(answer);
    const { variables: rows } = await PROVIDERS.vercel.variables!('t', 'shop');
    expect(rows.map((r) => [r.key, r.value, !!r.hidden])).toEqual([['URL', 'readable', false], ['SECRET', '', true], ['NAME', 'x', false]]);
  });
});

describe('failed deployments', () => {
  const failure = (n: number) => ({ id: `d${n}`, name: 'api', state: 'ERROR', created: Date.now() - (20 - n) * 60_000, error: 'exit 1' });

  it('reports each one once and keeps a diagnosis made since', async () => {
    const told = jest.spyOn(auditEmitter, 'log');
    expect(await syncDeployments('me', 'c1', 'render', [failure(1)])).toBe(1);
    incidents[0].diagnosis = 'Missing build script';
    expect(await syncDeployments('me', 'c1', 'render', [failure(1)])).toBe(0);
    expect(told).toHaveBeenCalledTimes(1);
    expect(incidents).toEqual([expect.objectContaining({ diagnosis: 'Missing build script', error_message: 'Deployment failed: exit 1' })]);
  });

  it('does not bring back old ones that were cleared for newer ones', async () => {
    const all = Array.from({ length: 10 }, (_, i) => failure(i + 1));
    expect(await syncDeployments('me', 'c1', 'render', all)).toBe(7);
    expect(await syncDeployments('me', 'c1', 'render', all)).toBe(0);
    expect(await syncDeployments('me', 'c1', 'render', [failure(11), ...all])).toBe(1);
    expect(incidents).toHaveLength(7);
  });

  it('shows the reason on the page when a key stops working', async () => {
    provider(renderAccount);
    await connect('render');
    provider(() => 401);
    const status = await getHostingProviderStatus('me', 'render');
    expect(status.connected && status.accounts[0].error).toContain('did not accept this API key');
  });
});
