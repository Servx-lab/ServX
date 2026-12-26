import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import axios from 'axios';

interface Device {
  id: string;
  device_fingerprint: string;
  status: string;
  is_main_device: boolean;
}

let devices: Device[] = [];
let teamMember: { role: string } | null = null;
let permissions: object | null = null;
let deleted: string[] = [];
let authPages: { id: string }[][] = [];

// Just enough of the Supabase query builder for user_devices
const mockQuery = () => {
  const filters: [string, unknown][] = [];
  const rows = () => devices.filter((d) => filters.every(([key, value]) => key === 'user_uuid' || (d as any)[key] === value));
  const query: any = {
    select: () => query,
    eq: (key: string, value: unknown) => (filters.push([key, value]), query),
    neq: () => query,
    order: () => query,
    update: () => query,
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    single: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (result: unknown) => void) => resolve({ data: rows(), error: null }),
  };
  return query;
};

const mockPermissions = () => {
  const query: any = {
    select: () => query,
    eq: () => query,
    delete: () => ({ eq: async (column: string) => (deleted.push(`team_access_control.${column}`), { error: null }) }),
    single: async () => ({ data: { permissions }, error: null }),
  };
  return query;
};

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => (table === 'team_access_control' ? mockPermissions() : mockQuery()),
    auth: { admin: { listUsers: async ({ page }: { page: number }) => ({ data: { users: authPages[page - 1] }, error: null }) } },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({ getRedisClient: async () => null }));
jest.mock('../models/Admin', () => ({
  findOne: () => Object.assign(Promise.resolve(teamMember), { select: async () => teamMember }),
  find: () => ({ select: async () => [{ id: 'owner-1', role: 'owner' }] }),
  countDocuments: async () => 1,
  deleteOne: async () => deleted.push('Admin'),
}));
jest.mock('../models/AccessControl', () => ({
  find: () => ({ select: async () => [{ ownerId: 'owner-1' }] }),
  deleteMany: async (filter: object) => deleted.push(`AccessControl ${JSON.stringify(filter)}`),
  findOneAndUpdate: async () => deleted.push('stored'),
}));

import { hasRecentEmailProof, isDeviceApproved } from '../src/core/services/deviceTrust';
import { requireRole } from '../src/core/middleware/isAdmin';
import requireRepoEditorOrAdmin from '../src/core/middleware/requireRepoEditorOrAdmin';
import { revokeAdmin, updateAdminPermissions } from '../src/domains/admin/service';
import usersRouter from '../src/domains/users/router';
import { approveDevice, listDevices, setMainDevice } from '../src/domains/devices/controller';
import { auditEmitter } from '../src/domains/operations/auditEmitter';
import { getAuditStream } from '../src/domains/operations/controller';
import { listAuthUsers } from '../src/domains/users/service';
import { isSignedByRender, isSignedByVercel, registerProviderWebhook } from '../src/domains/webhooks/providerWebhooks';

const NOW_S = Math.floor(Date.now() / 1000);

function tokenWith(payload: object): string {
  return `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
}

/** Runs a handler and returns the status it answered with, or the error it passed on. */
async function run(handler: any, req: object): Promise<number | 'next'> {
  let outcome: number | 'next' = 200;
  const res: any = { status: (code: number) => ((outcome = code), res), json: () => res };
  await handler({ headers: {}, query: {}, body: {}, user: { id: 'u1', email: 'u1@example.com' }, ...req }, res, (err?: any) => {
    outcome = err ? err.statusCode ?? err.status ?? 500 : 'next';
  });
  return outcome;
}

const device = (device_fingerprint: string, status: string, is_main_device = false): Device => ({
  id: device_fingerprint,
  device_fingerprint,
  status,
  is_main_device,
});

beforeEach(() => {
  devices = [];
  teamMember = null;
});

describe('device approval', () => {
  it('accepts only approved devices', async () => {
    devices = [device('main', 'APPROVED', true), device('new', 'PENDING'), device('bad', 'DENIED')];
    expect(await isDeviceApproved('u1', 'main')).toBe(true);
    expect(await isDeviceApproved('u1', 'new')).toBe(false);
    expect(await isDeviceApproved('u1', 'bad')).toBe(false);
    expect(await isDeviceApproved('u1', '')).toBe(false);
  });

  it('lets a waiting device in while approval is paused, but never a denied one', async () => {
    devices = [device('new', 'PENDING'), device('bad', 'DENIED')];
    process.env.DEVICE_APPROVAL = 'off';
    try {
      expect(await isDeviceApproved('u1', 'new')).toBe(true);
      expect(await isDeviceApproved('u1', 'bad')).toBe(false);
      expect(await isDeviceApproved('u1', '')).toBe(false);
    } finally {
      delete process.env.DEVICE_APPROVAL;
    }
    expect(await isDeviceApproved('u1', 'new')).toBe(false);
  });

  it('tells the page that approval is paused, with the real status of each device', async () => {
    devices = [device('new', 'PENDING')];
    const list = async () => {
      const json = jest.fn();
      await listDevices({ user: { id: 'u1' } } as any, { json } as any, jest.fn() as any);
      return json.mock.calls[0][0];
    };
    process.env.DEVICE_APPROVAL = 'off';
    try {
      expect(await list()).toMatchObject([{ status: 'PENDING', approval_paused: true }]);
    } finally {
      delete process.env.DEVICE_APPROVAL;
    }
    expect(await list()).toMatchObject([{ status: 'PENDING', approval_paused: false }]);
  });

  it('does not let a new device approve or promote itself', async () => {
    devices = [device('main', 'APPROVED', true), device('new', 'PENDING')];
    const asNewDevice = { headers: { 'x-device-uuid': 'new', authorization: `Bearer ${tokenWith({ amr: [{ method: 'password', timestamp: NOW_S }] })}` } };
    expect(await run(approveDevice, { ...asNewDevice, body: { device_fingerprint: 'new', status: 'APPROVED' } })).toBe(403);
    expect(await run(setMainDevice, { ...asNewDevice, body: { device_fingerprint: 'new' } })).toBe(403);
  });

  it('lets an approved second device take over only itself, and only with proof of the account email', async () => {
    devices = [device('main', 'APPROVED', true), device('second', 'APPROVED'), device('third', 'APPROVED')];
    const choose = (target: string, method: string) =>
      run(setMainDevice, {
        headers: { 'x-device-uuid': 'second', authorization: `Bearer ${tokenWith({ amr: [{ method, timestamp: NOW_S }] })}` },
        body: { device_fingerprint: target },
      });
    expect(await choose('second', 'password')).toBe(403);
    expect(await choose('third', 'otp')).toBe(403);
    expect(await choose('second', 'otp')).toBe(200);
  });

  it('treats only a recent emailed link as proof of the account email', () => {
    expect(hasRecentEmailProof(tokenWith({ amr: [{ method: 'otp', timestamp: NOW_S - 60 }] }))).toBe(true);
    expect(hasRecentEmailProof(tokenWith({ amr: [{ method: 'otp', timestamp: NOW_S - 3600 }] }))).toBe(false);
    expect(hasRecentEmailProof(tokenWith({ amr: [{ method: 'password', timestamp: NOW_S }] }))).toBe(false);
    expect(hasRecentEmailProof(tokenWith({}))).toBe(false);
  });
});

describe('team roles', () => {
  it('lets only the listed roles through', async () => {
    teamMember = { role: 'owner' };
    expect(await run(requireRole('owner'), {})).toBe('next');
    teamMember = { role: 'viewer' };
    expect(await run(requireRole('owner'), {})).toBe(403);
    teamMember = null;
    expect(await run(requireRole('owner', 'editor', 'viewer'), {})).toBe(403);
  });
});

describe('removing a teammate', () => {
  beforeEach(() => {
    deleted = [];
  });

  it('removes what was shared with them, and what they shared', async () => {
    teamMember = { role: 'owner' };
    await revokeAdmin('u1', 'owner-1');
    expect(deleted).toEqual([
      'team_access_control.user_id',
      'team_access_control.owner_id',
      'AccessControl {"$or":[{"userId":"u1"},{"ownerId":"u1"}]}',
      'Admin',
    ]);
  });

  it('does not let the last owner leave', async () => {
    teamMember = { role: 'owner' };
    await expect(revokeAdmin('u1', 'u1')).rejects.toThrow('at least one owner');
    expect(deleted).toEqual([]);
  });

  it('shares nothing with someone who is not on the team', async () => {
    await expect(updateAdminPermissions('owner-1', 'stranger', {} as any)).rejects.toThrow('not on the team');
    expect(deleted).toEqual([]);
  });
});

describe('what belongs to one user', () => {
  // The last check before the search itself
  const guard = (usersRouter as any).stack[0].route.stack.at(-2).handle;

  it('lets only a team owner search all accounts, also while the team is empty', async () => {
    expect(await run(guard, {})).toBe(403);
    teamMember = { role: 'viewer' };
    expect(await run(guard, {})).toBe(403);
    teamMember = { role: 'owner' };
    expect(await run(guard, {})).toBe('next');
  });

  it('streams an event only to its own user', async () => {
    const listen = async (id: string) => {
      const sent: string[] = [];
      const req = Object.assign(new EventEmitter(), { user: { id, email: 'same@example.com' } });
      await getAuditStream(req, { writeHead: jest.fn(), write: (text: string) => sent.push(text) } as any, jest.fn() as any);
      return { sent, leave: () => req.emit('close') };
    };
    const [ann, ben] = [await listen('ann'), await listen('ben')];
    auditEmitter.log('ann', 'task', 'Backed up shop-db');
    ann.leave();
    ben.leave();
    expect(ann.sent.join()).toContain('shop-db');
    expect(ben.sent.join()).not.toContain('shop-db');
  });
});

describe('finding accounts', () => {
  it('reads every page', async () => {
    authPages = [[{ id: 'a' }], [{ id: 'b' }], []];
    expect(await listAuthUsers()).toEqual([{ id: 'a' }, { id: 'b' }]);
  });
});

describe('repository access', () => {
  const open = (repo: string) => run(requireRepoEditorOrAdmin, { user: { uid: 'u1' }, params: { owner: 'acme', repo } });
  const grant = (repoKeys?: string[]) => ({
    repos: [{ name: 'acme/app', canViewCommits: true }],
    global: {},
    granularAllow: repoKeys ? { repoKeys } : null,
  });

  it('follows the allow-list, where an empty list allows nothing', async () => {
    teamMember = { role: 'viewer' };
    permissions = grant();
    expect(await open('app')).toBe('next');
    permissions = grant(['Acme/App']);
    expect(await open('app')).toBe('next');
    permissions = grant([]);
    expect(await open('app')).toBe(403);
  });

  it('does not accept the same repository name under another owner', async () => {
    teamMember = { role: 'viewer' };
    permissions = { ...grant(), repos: [{ name: 'other/app', canViewCommits: true }] };
    expect(await open('app')).toBe(403);
  });
});

describe('deploy webhooks', () => {
  const body = '{"type": "deploy_ended"}';

  it('verifies the Render signature over the id, time and raw body', () => {
    const secret = `whsec_${Buffer.from('render-secret').toString('base64')}`;
    const sign = (timestamp: number) => ({
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(timestamp),
      'webhook-signature': `v1,${crypto.createHmac('sha256', 'render-secret').update(`msg_1.${timestamp}.${body}`).digest('base64')}`,
    });
    expect(isSignedByRender(sign(NOW_S), body, secret)).toBe(true);
    expect(isSignedByRender(sign(NOW_S), `${body} `, secret)).toBe(false);
    expect(isSignedByRender(sign(NOW_S - 3600), body, secret)).toBe(false);
    expect(isSignedByRender({}, body, secret)).toBe(false);
  });

  it('verifies the Vercel signature over the raw body', () => {
    const signature = crypto.createHmac('sha1', 'vercel-secret').update(body).digest('hex');
    expect(isSignedByVercel({ 'x-vercel-signature': signature }, body, 'vercel-secret')).toBe(true);
    expect(isSignedByVercel({ 'x-vercel-signature': signature }, `${body} `, 'vercel-secret')).toBe(false);
    expect(isSignedByVercel({}, body, 'vercel-secret')).toBe(false);
  });

  it('keeps the secret the provider issues', async () => {
    process.env.API_BASE_URL = 'https://api.test';
    jest.spyOn(axios, 'get').mockResolvedValue({ data: [{ owner: { id: 'tea-1' } }] });
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { id: 'whk-1', secret: 'issued' } });

    for (const provider of ['render', 'vercel']) {
      expect(await registerProviderWebhook(provider, 'key')).toEqual({ webhookId: 'whk-1', webhookSecret: 'issued' });
    }
    expect(post.mock.calls[0][1]).toMatchObject({ ownerId: 'tea-1', url: 'https://api.test/api/webhooks/render/deploy', enabled: true, eventFilter: ['deploy_ended'] });
    expect(post.mock.calls[1][1]).toMatchObject({ events: ['deployment.error'] });
  });
});
