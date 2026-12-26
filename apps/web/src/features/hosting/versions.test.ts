import { describe, expect, it } from 'vitest';

import { suggested } from './versions';

const v = (id: string, created: number, more = {}) => ({ id, created, online: false, ...more });

describe('the version that is offered first', () => {
  it('is the last one before the one online', () => {
    expect(suggested([v('c', 3, { online: true }), v('b', 2), v('a', 1)])?.id).toBe('b');
  });
  it('skips what the provider refuses, and the same commit again', () => {
    expect(suggested([v('d', 4, { online: true, sha: 'x' }), v('c', 3, { sha: 'x' }), v('b', 2, { refused: 'too old' }), v('a', 1, { sha: 'y' })])?.id).toBe('a');
  });
  it('is older than the one online after going back, and a newer one when there is no older', () => {
    const list = [v('c', 3), v('b', 2, { online: true }), v('a', 1)];
    expect(suggested(list)?.id).toBe('a');
    expect(suggested(list.slice(0, 2))?.id).toBe('c');
  });
  it('is the latest when nothing is online, and none when there is no other', () => {
    expect(suggested([v('b', 2), v('a', 1)])?.id).toBe('b');
    expect(suggested([v('a', 1, { online: true })])).toBeUndefined();
  });
});
