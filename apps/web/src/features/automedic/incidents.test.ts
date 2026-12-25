import { describe, expect, it } from 'vitest';
import { findIncident, firstToShow, isBeingRead, newFailures } from './incidents';
import type { Incident } from './types';

const now = Date.now();
const incident = (id: string, more: Partial<Incident> = {}) =>
  ({ id, timestamp: new Date(now - 60_000).toISOString(), status: 'ACTIVE', path: 'github - shop', metadata: { source: 'github' }, ...more }) as Incident;

describe('alerts about failures', () => {
  it('tells about each new open failure once', () => {
    const list = [incident('b'), incident('a'), incident('c', { status: 'RESOLVED' })];
    expect(newFailures(list, new Set(['a'])).map((i) => i.id)).toEqual(['b']);
  });

  it('stays quiet about old failures when the page opens', () => {
    const old = new Date(now - 3_600_000).toISOString();
    expect(newFailures([incident('old', { timestamp: old }), incident('fresh')], null).map((i) => i.id)).toEqual(['fresh']);
  });
});

describe('choosing the incident to show', () => {
  const list = [incident('DEP-x-3', { status: 'RESOLVED' }), incident('DEP-x-2')];
  it('starts with the latest open one', () => expect(firstToShow(list)?.id).toBe('DEP-x-2'));
  it('finds one by its deployment', () => expect(findIncident(list, '3')?.id).toBe('DEP-x-3'));
  it('knows when the log is still being read', () => {
    expect(isBeingRead(incident('a'))).toBe(true);
    expect(isBeingRead(incident('a', { metadata: { source: 'github', diagnosis: { kind: 'crash' } } }))).toBe(false);
  });
});
