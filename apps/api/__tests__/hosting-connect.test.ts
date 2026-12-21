import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';

let saved: object[] = [];
jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      const query: any = {
        insert: (rows: object[]) => (saved.push(...rows), query),
        select: () => query,
        eq: () => query,
        single: async () => ({ data: { id: 'c1', name: 'n', created_at: 'now' }, error: null }),
        then: (resolve: (result: unknown) => void) => resolve({ data: [], error: null }),
      };
      return query;
    },
  },
}));
jest.mock('../src/core/services/redisCache', () => ({
  cacheGet: async () => null,
  cacheSet: async () => undefined,
  cacheDel: async () => undefined,
}));

import { saveHostingToken } from '../src/domains/connections/service';

const connect = (provider: string) => saveHostingToken('user', 'user@test', provider, 'name', 'Default', 'token', {});

describe('connecting a hosting account', () => {
  beforeEach(() => {
    saved = [];
    jest.restoreAllMocks();
  });

  it.each(['aws', 'coolify'])('refuses %s, which ServX cannot read', async (provider) => {
    await expect(connect(provider)).rejects.toThrow('not supported yet');
    expect(saved).toEqual([]);
  });

  it.each(['railway', 'fly'])('refuses a %s token the provider rejects with a 200', async (provider) => {
    jest.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: { data: null, errors: [{ message: 'Not Authorized' }] } });
    await expect(connect(provider)).rejects.toThrow('Not Authorized');
    expect(saved).toEqual([]);
  });
});
