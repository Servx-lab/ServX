import { beforeEach, describe, expect, it, jest } from '@jest/globals';

let teamMember: { role: string } | null = null;
let grantOwner: string | null = null;
let permissions: object | null = null;
const ownRows = new Set<string>();

// Just enough of the Supabase query builder for team_access_control and the vault tables
const mockQuery = (table: string) => {
  const filters: Record<string, unknown> = {};
  const query: any = {
    select: () => query,
    eq: (key: string, value: unknown) => ((filters[key] = value), query),
    neq: () => query,
    order: () => query,
    limit: async () => ({ data: grantOwner ? [{ owner_id: grantOwner }] : [], error: null }),
    single: async () => ({ data: permissions ? { permissions } : null, error: null }),
    maybeSingle: async () => ({
      data: table !== 'team_access_control' && ownRows.has(`${table}:${filters.id}:${filters.user_id}`) ? { id: filters.id } : null,
      error: null,
    }),
  };
  return query;
};

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: { from: (table: string) => mockQuery(table) } }));
jest.mock('../src/core/services/redisCache', () => ({ getRedisClient: async () => null }));
jest.mock('../src/domains/github/service', () => ({})); // pulls in ESM-only Octokit
jest.mock('../models/Admin', () => ({ findOne: () => ({ select: async () => teamMember }) }));
jest.mock('../models/AccessControl', () => ({ findOne: () => ({ select: async () => null }) }));

import { canSeeConnection, resolveConnectionOwner } from '../src/domains/admin/service';

const grant = (overrides: object = {}) => ({
  repos: [],
  dbs: [],
  global: {
    isFullControl: false,
    canBanIPs: false,
    canViewDeviceUUIDs: false,
    canAccessHosting: true,
    canAccessGithub: false,
    canAccessDatabases: true,
  },
  granularAllow: { serverIds: ['srv-1'], databaseIds: [] },
  ...overrides,
});

describe('shared connections', () => {
  beforeEach(() => {
    teamMember = { role: 'viewer' };
    grantOwner = 'owner-1';
    permissions = grant();
    ownRows.clear();
  });

  it('allows only listed connections, and an empty list allows none', () => {
    expect(canSeeConnection(grant() as any, 'srv-1', 'hosting')).toBe(true);
    expect(canSeeConnection(grant() as any, 'srv-2', 'hosting')).toBe(false);
    expect(canSeeConnection(grant() as any, 'db-1', 'database')).toBe(false);
    expect(canSeeConnection(grant({ granularAllow: null }) as any, 'db-1', 'database')).toBe(true);
  });

  it('turning a category off hides it even without allow lists', () => {
    const off = grant({ granularAllow: null });
    (off.global as any).canAccessHosting = false;
    expect(canSeeConnection(off as any, 'srv-1', 'hosting')).toBe(false);
  });

  it("opens a granted connection from the owner's vault", async () => {
    expect(await resolveConnectionOwner('teammate', 'srv-1', 'hosting')).toBe('owner-1');
  });

  it('keeps everything else on the user, so it stays not found', async () => {
    expect(await resolveConnectionOwner('teammate', 'srv-2', 'hosting')).toBe('teammate');
    teamMember = null;
    expect(await resolveConnectionOwner('stranger', 'srv-1', 'hosting')).toBe('stranger');
    teamMember = { role: 'owner' };
    expect(await resolveConnectionOwner('other-owner', 'srv-1', 'hosting')).toBe('other-owner');
  });

  it("prefers the user's own connection", async () => {
    ownRows.add('hosting_vault:srv-1:teammate');
    expect(await resolveConnectionOwner('teammate', 'srv-1', 'hosting')).toBe('teammate');
  });
});
