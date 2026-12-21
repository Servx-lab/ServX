import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const open = [
  { id: 'fixed', dedupe_key: 'header:up.test:x-frame-options', asset_value: 'up.test' },
  { id: 'still-there', dedupe_key: 'header:up.test:referrer-policy', asset_value: 'up.test' },
  { id: 'unreachable', dedupe_key: 'header:down.test:x-frame-options', asset_value: 'down.test' },
];
let resolvedIds: string[] = [];

const mockQuery = (table: string) => {
  let updating = false;
  let values: string[] = [];
  const query: any = {
    select: () => query,
    eq: () => query,
    like: () => query,
    upsert: () => query,
    update: () => ((updating = true), query),
    in: (_column: string, list: string[]) => ((values = list), query),
    then: (resolve: (result: unknown) => void) => {
      if (updating) resolvedIds.push(...values);
      const data = table === 'exposure_findings' && !updating ? open.filter((f) => values.includes(f.asset_value)) : [];
      resolve({ data, error: null });
    },
  };
  return query;
};

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: { from: (table: string) => mockQuery(table) } }));
jest.mock('dns', () => ({
  promises: {
    resolve: async (host: string) => {
      if (['up.test', 'down.test'].includes(host)) return ['203.0.113.1'];
      throw new Error('ENOTFOUND');
    },
    resolveMx: async () => [],
    resolveTxt: async () => [],
    resolveNs: async () => [],
    resolve6: async () => [],
  },
}));

import { runScan } from '../src/domains/exposure/service';

describe('exposure scan', () => {
  beforeEach(() => {
    resolvedIds = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('down.test')) throw new Error('connect ETIMEDOUT');
      return new Response('', { headers: { 'x-frame-options': 'DENY' } });
    });
  });

  it('resolves findings that are gone', async () => {
    await runScan('user', 'user@test', 'up.test');
    expect(resolvedIds).toEqual(['fixed']);
  });

  it('keeps findings open when the host could not be checked', async () => {
    await runScan('user', 'user@test', 'down.test');
    expect(resolvedIds).toEqual([]);
  });
});
