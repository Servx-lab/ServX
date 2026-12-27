import { describe, expect, it } from 'vitest';

import { guessPair, isWorthALook, missingLines, noteText, shortNames, summary } from './compareWords';
import type { SettingRow, SettingsPlaceInfo } from './types';

const place = (name: string, more: Partial<SettingsPlaceInfo> = {}): SettingsPlaceInfo => ({
  provider: 'render', connectionId: 'a', serviceId: name, environment: '', name, account: 'Render · Acme', ...more,
});
const vercel = (environment: string) => place('shop', { provider: 'vercel', connectionId: 'v', serviceId: 'p1', environment, environmentName: environment, account: 'Vercel · Acme' });

describe('what to compare a service with', () => {
  it('is preview for a Vercel project', () => {
    const { left, right } = guessPair([vercel('production'), vercel('preview'), vercel('development')], 'v', 'p1');
    expect([left?.environment, right?.environment]).toEqual(['production', 'preview']);
  });

  it.each([
    ['the same name in the account', [place('api'), place('api-staging'), place('api', { serviceId: '2' })], '2'],
    ['the same name elsewhere', [place('api'), place('api', { serviceId: '3', connectionId: 'b' })], '3'],
    ['a name that goes on', [place('api'), place('worker'), place('api-staging')], 'api-staging'],
    ['nothing alike', [place('api'), place('worker')], undefined],
  ])('is %s', (_, places, expected) => {
    expect(guessPair(places, 'a', 'api').right?.serviceId).toBe(expected);
  });

  it('is nothing for a service that is not listed', () => {
    expect(guessPair([place('api')], 'a', 'gone')).toEqual({});
  });
});

describe('the names of both', () => {
  it.each([
    [vercel('production'), vercel('preview'), 'production', 'preview'],
    [place('api'), place('worker'), 'api', 'worker'],
    [place('api', { environmentName: 'Store · production' }), place('api', { environmentName: 'Store · staging' }), 'production', 'staging'],
    [place('api', { environmentName: 'Store · production' }), place('web', { environmentName: 'Store · production' }), 'api', 'web'],
    [vercel('production'), place('shop'), 'shop · production', 'shop'],
    [place('api'), place('api', { connectionId: 'b', account: 'Render · Other' }), 'api (Render · Acme)', 'api (Render · Other)'],
    [place('api'), place('api', { serviceId: '2' }), 'the first', 'the second'],
  ])('tell them apart', (left, right, a, b) => {
    expect(shortNames(left, right)).toEqual({ left: a, right: b });
  });
});

describe('the result', () => {
  const names = { left: 'Production', right: 'Preview' };
  const rows: SettingRow[] = [
    { key: 'A', state: 'missing', missingIn: 'left', notes: [] },
    { key: 'B', state: 'missing', missingIn: 'right', notes: [] },
    { key: 'C', state: 'missing', missingIn: 'left', notes: [] },
    { key: 'D', state: 'different', notes: [] },
    { key: 'E', state: 'same', notes: [] },
    { key: 'F', state: 'same', notes: [{ kind: 'localhost', side: 'left' }] },
  ];

  it('is one sentence', () => {
    expect(summary(rows, names)).toBe('2 missing in Production, 1 missing in Preview, 1 different, 2 the same.');
    expect(summary([], names)).toBe('Neither has variables of its own.');
  });

  it('shows equal ones only when something is odd about them', () => {
    expect(rows.filter(isWorthALook).map((r) => r.key)).toEqual(['A', 'B', 'C', 'D', 'F']);
  });

  it('gives the missing names as lines to paste', () => {
    expect(missingLines(rows, 'left')).toBe('A=\nC=');
  });

  it('says where a value is hidden', () => {
    expect(noteText({ kind: 'hidden' }, names)).toContain('in both');
    expect(noteText({ kind: 'hidden', side: 'right' }, names)).toContain('in Preview');
  });
});
