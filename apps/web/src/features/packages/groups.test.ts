import { describe, expect, it } from 'vitest';

import type { Finding, Installed } from './api';
import { groupByPackage, partsOf } from './groups';

const place = (part: Partial<Installed> = {}): Installed => ({ version: '4.17.15', file: 'package-lock.json', dev: false, upgrade: '4.18.1', left: 0, ...part });
const finding = (id: string, part: Partial<Finding> = {}): Finding => ({
  id, ecosystem: 'npm', package: 'lodash', report: `GHSA-${id}`, cve: null, summary: 'x', severity: 'medium', malware: false, dev: false, installed: [place()], foundAt: '2026-12-26T12:00:00Z', hidden: false, ...part,
});

describe('groupByPackage', () => {
  it('puts the holes of a package together, the worst first', () => {
    const [malware, lodash, ws] = groupByPackage([
      finding('a'),
      finding('b', { package: 'ws', severity: 'low' }),
      finding('c', { severity: 'high' }),
      finding('d', { package: 'zzz', malware: true, severity: 'critical' }),
    ]);
    expect([malware.name, lodash.name, ws.name]).toEqual(['zzz', 'lodash', 'ws']);
    expect(lodash).toMatchObject({ severity: 'high', findings: [{ id: 'c' }, { id: 'a' }] });
  });

  it('names each installed version once, with where it comes from', () => {
    const [group] = groupByPackage([
      finding('a', { installed: [place({ via: 'grunt' }), place({ file: 'web/yarn.lock', direct: true }), place({ version: '3.0.0', upgrade: null, left: 1 })] }),
      finding('b', { installed: [place({ via: 'grunt' })] }),
    ]);
    expect(group.versions).toEqual([
      { version: '4.17.15', upgrade: '4.18.1', left: 0, files: ['package-lock.json', 'web/yarn.lock'], via: ['grunt'], direct: true },
      { version: '3.0.0', upgrade: null, left: 1, files: ['package-lock.json'], via: [], direct: false },
    ]);
  });

  it('keeps packages of the same name from different places apart', () => {
    expect(groupByPackage([finding('a'), finding('b', { ecosystem: 'PyPI' })])).toHaveLength(2);
  });
});

it('shows a hidden finding only among the hidden ones', () => {
  const parts = partsOf([finding('a'), finding('b', { dev: true }), finding('c', { hidden: true }), finding('d', { hidden: true, dev: true })]);
  expect([parts.product, parts.dev, parts.hidden].map((list) => list.flatMap((g) => g.findings.map((f) => f.id)))).toEqual([['a'], ['b'], ['c', 'd']]);
});
