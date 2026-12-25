import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

type Row = Record<string, any>;
let rows: Row[] = [];
let reads = 0;
let down = false;
let slow = false;
let grant: any = null;

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      const filters: [string, unknown][] = [];
      let change: Row | null = null;
      let remove = false;
      const run = () => {
        if (down) return { data: null, error: { code: '08006', message: 'database is away' } };
        const hits = rows.filter((row) => filters.every(([k, v]) => row[k] === v));
        // The rule of the real table
        if (change?.is_maintenance && hits.some((r) => r.verification_status !== 'VERIFIED')) return { data: null, error: { code: '23514' } };
        if (change) hits.forEach((row) => Object.assign(row, change));
        else if (remove) rows = rows.filter((row) => !hits.includes(row));
        else reads++;
        return { data: hits.map((row) => ({ ...row })), error: null };
      };
      const query: any = {
        select: () => query,
        order: () => query,
        eq: (k: string, v: unknown) => (filters.push([k, v]), query),
        update: (row: Row) => ((change = row), query),
        delete: () => ((remove = true), query),
        maybeSingle: async () => {
          if (slow) await new Promise(() => undefined);
          const { data, error } = run();
          return { data: data?.[0] ?? null, error };
        },
        then: (resolve: (result: unknown) => void) => resolve(run()),
      };
      return query;
    },
  },
}));
jest.mock('../src/domains/github/token', () => ({ withGithub: jest.fn() }));
jest.mock('../src/domains/admin/service', () => ({
  getTeamGrant: async () => grant,
  canSwitch: ({ pins }: any, pin: string) => pins.includes(pin),
}));

import { getUserRepositories, removeRepository, toggleMaintenance } from '../src/domains/repositories/service';
import { checkMaintenance, noteSite, saveSites } from '../src/domains/repositories/status';

let next = 0;
/** Every test uses its own PINs: the answers are remembered between them. */
const newPin = () => `svx_${(++next).toString(16).padStart(24, '0')}`;
const add = (row: Row = {}) => {
  const full = { user_uuid: 'owner', servx_pin: newPin(), github_repo_full_name: 'acme/shop', is_maintenance: false, verification_status: 'VERIFIED', seen_origins: {}, ...row };
  rows.push(full);
  return full;
};
const owner = { id: 'owner', email: 'owner@example.com' };
const mate = { id: 'mate', email: 'mate@example.com' };

beforeEach(() => {
  rows = [];
  reads = 0;
  down = false;
  slow = false;
  grant = null;
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.useRealTimers());

describe('what the apps of the users hear', () => {
  it('reads the database once for many visitors', async () => {
    const { servx_pin } = add({ is_maintenance: true });
    const answers = await Promise.all(Array.from({ length: 500 }, () => checkMaintenance(servx_pin)));
    expect(answers.every((a) => a === true)).toBe(true);
    expect(reads).toBe(1);
  });

  it('never says "off" because the database is away', async () => {
    const { servx_pin } = add({ is_maintenance: true });
    down = true;
    await expect(checkMaintenance(servx_pin)).rejects.toMatchObject({ code: '08006' });

    down = false;
    expect(await checkMaintenance(servx_pin)).toBe(true);
    down = true;
    jest.advanceTimersByTime(60_000);
    expect(await checkMaintenance(servx_pin)).toBe(true);
  });

  it('answers from memory when the database is slow', async () => {
    const { servx_pin } = add({ is_maintenance: true });
    await checkMaintenance(servx_pin);
    jest.advanceTimersByTime(60_000);
    slow = true;
    const answer = checkMaintenance(servx_pin);
    await jest.advanceTimersByTimeAsync(1_500);
    expect(await answer).toBe(true);
  });

  it('follows a flip at once', async () => {
    const { servx_pin } = add();
    expect(await checkMaintenance(servx_pin)).toBe(false);
    await toggleMaintenance(owner, servx_pin, true);
    expect(await checkMaintenance(servx_pin)).toBe(true);
  });

  it('knows an unknown PIN, and does not look up what cannot be one', async () => {
    expect(await checkMaintenance(newPin())).toBeNull();
    reads = 0;
    expect(await checkMaintenance('svx_x')).toBeNull();
    expect(reads).toBe(0);
  });

  it('remembers which sites listen, ten at most, the latest first', async () => {
    const row = add({ seen_origins: { 'https://old.example': '2020-01-01T00:00:00.000Z' } });
    for (let i = 0; i < 14; i++) {
      jest.advanceTimersByTime(10);
      noteSite(row.servx_pin, `https://s${i}.example`);
    }
    for (const bad of [undefined, 'null', 'https://a.example/path', `https://${'a'.repeat(300)}`]) noteSite(row.servx_pin, bad);
    await saveSites();
    const saved = Object.keys(rows[0].seen_origins);
    expect(saved).toHaveLength(10);
    expect(saved[0]).toBe('https://s13.example');
    expect(saved).not.toContain('https://old.example');
  });
});

describe('who flips a switch', () => {
  it('records who did it', async () => {
    const { servx_pin } = add();
    expect(await toggleMaintenance(owner, servx_pin, true)).toMatchObject({ is_maintenance: true, maintenance_changed_by: 'owner@example.com' });
  });

  it('is nobody but the owner without a grant', async () => {
    const { servx_pin } = add();
    await expect(toggleMaintenance(mate, servx_pin, true)).rejects.toMatchObject({ statusCode: 404 });
    grant = { ownerId: 'owner', permissions: { pins: ['another'] } };
    await expect(toggleMaintenance(mate, servx_pin, true)).rejects.toMatchObject({ statusCode: 404 });
    expect(rows[0].is_maintenance).toBe(false);
  });

  it('is a teammate for the shared switches only', async () => {
    const [shared, hidden, unfinished] = [add(), add(), add({ verification_status: 'ENV_OK' })];
    grant = { ownerId: 'owner', permissions: { pins: [shared.servx_pin, unfinished.servx_pin] } };
    expect((await getUserRepositories('mate')).map((r: Row) => [r.servx_pin, r.shared])).toEqual([[shared.servx_pin, true]]);
    expect(await toggleMaintenance(mate, shared.servx_pin, true)).toMatchObject({ is_maintenance: true, shared: true });
    await expect(removeRepository('mate', shared.servx_pin)).rejects.toMatchObject({ statusCode: 404 });
    await expect(toggleMaintenance(mate, hidden.servx_pin, true)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('is nobody before an app is connected', async () => {
    const { servx_pin } = add({ verification_status: 'AUTH_OK' });
    await expect(toggleMaintenance(owner, servx_pin, true)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('cannot be removed while it is on', async () => {
    const { servx_pin } = add({ is_maintenance: true });
    await expect(removeRepository('owner', servx_pin)).rejects.toMatchObject({ statusCode: 409 });
    await toggleMaintenance(owner, servx_pin, false);
    await removeRepository('owner', servx_pin);
    expect(rows).toHaveLength(0);
    expect(await checkMaintenance(servx_pin)).toBeNull();
  });
});
