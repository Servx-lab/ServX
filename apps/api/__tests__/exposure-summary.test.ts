import { beforeEach, describe, expect, it, jest } from '@jest/globals';

let assets: unknown[] = [];
let open: unknown[] = [];
let resolved: unknown[] = [];

const mockQuery = (table: string) => {
  let closed = false;
  const query: any = {
    select: () => query,
    order: () => query,
    eq: (column: string, value: unknown) => {
      if (column === 'resolved') closed = value === true;
      return query;
    },
    then: (resolve: (result: unknown) => void) => {
      const data = table === 'exposure_assets' ? assets : closed ? resolved : open;
      resolve({ data, count: data.length, error: null });
    },
  };
  return query;
};

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: { from: (table: string) => mockQuery(table) } }));

import { getExposureSummary } from '../src/domains/exposure/service';

const leakedKey = { category: 'codebase', severity: 'CRITICAL', asset_value: 'acme/shop', title: 'Leaked key', dedupe_key: 'k' };

describe('exposure summary', () => {
  beforeEach(() => {
    assets = [];
    open = [];
    resolved = [];
  });

  it('says nothing was checked when nothing was scanned', async () => {
    expect((await getExposureSummary('user')).checkedCategories).toEqual([]);
  });

  it('counts code findings for an account with no addresses', async () => {
    open = [leakedKey];
    const summary = await getExposureSummary('user');
    expect(summary.checkedCategories).toEqual(['codebase']);
    expect(summary.openFindings.byCategory).toEqual({ codebase: 1 });
    expect(summary.score.breakdown.codebase).toBeLessThan(100);
    expect(summary.score.breakdown.network).toBe(100);
  });

  it('keeps code marked as checked once its findings are resolved', async () => {
    open = [];
    resolved = [leakedKey];
    expect((await getExposureSummary('user')).checkedCategories).toEqual(['codebase']);
  });

  it('marks web headers as checked once an address is scanned', async () => {
    assets = [{ asset_type: 'DOMAIN' }];
    expect((await getExposureSummary('user')).checkedCategories).toContain('web_headers');
  });
});
