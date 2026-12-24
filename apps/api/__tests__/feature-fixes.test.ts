import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
let failReads = false;
const cleared: string[] = [];

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      let change: Row | null = null;
      let remove = false;
      let max = Infinity;
      const run = () => {
        if (failReads) return { data: null, error: new Error('database unreachable') };
        const rows = (tables[table] ??= []);
        let hits = rows.filter((row) => filters.every(([k, v]) => row[k] === v));
        if (change) {
          if (change.id && rows.some((row) => row.id === change!.id)) hits = rows.filter((row) => row.id === change!.id);
          else rows.push((hits = [{ ...change }])[0]);
          hits.forEach((row) => Object.assign(row, change));
        }
        if (remove) tables[table] = rows.filter((row) => !hits.includes(row));
        return { data: hits.slice(0, max), error: null };
      };
      const one = () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      };
      const query: any = {
        select: () => query,
        order: () => query,
        eq: (k: string, v: unknown) => (filters.push([k, v]), query),
        limit: (n: number) => ((max = n), query),
        upsert: (row: Row) => ((change = row), query),
        delete: () => ((remove = true), query),
        single: async () => one(),
        maybeSingle: async () => one(),
        then: (resolve: (result: unknown) => void) => resolve(run()),
      };
      return query;
    },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({
  cacheGet: async () => null,
  cacheSet: async () => undefined,
  cacheDel: async () => undefined,
  cacheDelPattern: async (pattern: string) => void cleared.push(pattern),
}));
jest.mock('@octokit/rest', () => ({ Octokit: class {} }));
jest.mock('../src/config/cloudinary', () => ({ __esModule: true, default: { uploader: { destroy: async () => undefined } } }));

import { deleteConnection, getHostingCredentials, getUserConnections } from '../src/domains/connections/service';
import { computeExposureScore } from '../src/domains/exposure/scoring';
import { fetchRepoDetails } from '../src/domains/github/service';
import { getAuthUrl } from '../src/domains/gmail/service';
import { saveProjectGroup } from '../src/domains/security/service';
import { registerProviderWebhook } from '../src/domains/webhooks/providerWebhooks';
import errorHandler from '../src/core/middleware/errorHandler';

const account = (id: string, user_id = 'me') => ({
  id, user_id, provider: 'Vercel', encrypted_config: JSON.stringify({ token: `token-${id}` }), iv: '',
});

const env = { ...process.env };
beforeEach(() => {
  tables = {};
  failReads = false;
  cleared.length = 0;
});
afterEach(() => {
  process.env = { ...env };
  jest.restoreAllMocks();
});

describe('several hosting accounts of one provider', () => {
  beforeEach(() => {
    tables.hosting_vault = [account('a'), account('b'), account('c', 'someone-else')];
  });

  it('uses the account that was asked for, and never another user\'s', async () => {
    expect((await getHostingCredentials('me', 'vercel', 'b'))?.token).toBe('token-b');
    expect((await getHostingCredentials('me', 'vercel'))?.token).toBe('token-a');
    expect(await getHostingCredentials('me', 'vercel', 'c')).toBeNull();
  });

  it('removes only the chosen account and drops the cached list', async () => {
    await deleteConnection('b', 'me');
    expect(tables.hosting_vault.map((row) => row.id)).toEqual(['a', 'c']);
    expect(cleared).toContain('hosting:status:me:*');
  });

  it('reports a database failure instead of an empty list', async () => {
    failReads = true;
    await expect(getUserConnections('me')).rejects.toThrow('database unreachable');
  });
});

describe('project groups', () => {
  it('cannot take over a group of another user', async () => {
    tables.project_groups = [{ id: 'g1', user_id: 'someone-else', name: 'Theirs' }];
    await expect(saveProjectGroup('me', { id: 'g1', name: 'Mine' })).rejects.toThrow('Group not found');
    expect(tables.project_groups[0]).toMatchObject({ user_id: 'someone-else', name: 'Theirs' });
  });

  it('still updates your own', async () => {
    tables.project_groups = [{ id: 'g1', user_id: 'me', name: 'Old' }];
    expect(await saveProjectGroup('me', { id: 'g1', name: 'New' })).toMatchObject({ name: 'New' });
  });
});

describe('addresses other services call back', () => {
  it('sends Google back to this server without extra settings', () => {
    Object.assign(process.env, { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', RENDER_EXTERNAL_URL: 'https://api.test/' });
    delete process.env.GOOGLE_REDIRECT_URI;
    delete process.env.API_BASE_URL;
    expect(new URL(getAuthUrl()).searchParams.get('redirect_uri')).toBe('https://api.test/api/auth/google/callback');
  });

  it('registers no deploy webhook when the server has no public address', async () => {
    delete process.env.RENDER_EXTERNAL_URL;
    delete process.env.API_BASE_URL;
    const post = jest.spyOn(axios, 'post');
    expect(await registerProviderWebhook('vercel', 'token')).toEqual({});
    expect(post).not.toHaveBeenCalled();
  });
});

it('reads the result of a GitHub deployment from its statuses', async () => {
  const url = 'https://api.github.com/repos/o/r/deployments/1';
  jest.spyOn(axios, 'get').mockImplementation(async (target: string) => {
    if (target.startsWith(`${url}/statuses`)) return { data: [{ state: 'success', environment_url: 'https://live.test' }] };
    if (target.includes('/deployments?')) return { data: [{ id: 1, environment: 'production', url }] };
    if (target.endsWith('/repos/o/r')) return { data: { id: 1, html_url: 'https://github.com/o/r', owner: { login: 'o' } } };
    return { data: target.endsWith('/languages') ? {} : [] };
  });
  const { deployments } = await fetchRepoDetails('t', 'o', 'r');
  expect(deployments).toEqual([expect.objectContaining({ state: 'success', url: 'https://live.test' })]);
});

it('scores a finding of an unknown category without breaking the score', () => {
  const { score, breakdown } = computeExposureScore([{ category: 'codebase', severity: 'HIGH' } as any]);
  expect(score).toBe(80);
  expect(Object.values(breakdown)).toEqual([100, 100, 100, 100, 100]);
});

it('answers unreadable input with a 4xx, not an incident', async () => {
  const res: any = { status: jest.fn(() => res), json: jest.fn() };
  await errorHandler(Object.assign(new Error('bad json'), { status: 400, expose: true }), {} as any, res, jest.fn() as any);
  expect(res.status).toHaveBeenCalledWith(400);
});
