import { beforeEach, describe, expect, it } from 'vitest';

import { readCache, setCacheOwner, writeCache } from './useLocalCache';

const KEY = 'servx_cached_data';

beforeEach(() => {
  setCacheOwner(null);
  localStorage.clear();
});

describe('what the browser keeps', () => {
  it('comes back for the same user', () => {
    setCacheOwner('ann');
    writeCache('ann', { githubRepos: ['ann/app'] });
    setCacheOwner('ann');
    expect(readCache()?.githubRepos).toEqual(['ann/app']);
  });

  it('is gone for another user, with or without a sign-out in between', () => {
    setCacheOwner('ann');
    writeCache('ann', { githubRepos: ['ann/app'] });
    setCacheOwner('ben');
    expect(readCache()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('is not shown when it has no owner, as before owners were stored', () => {
    localStorage.setItem(KEY, JSON.stringify({ githubRepos: ['ann/app'] }));
    setCacheOwner('ben');
    expect(readCache()).toBeNull();
  });

  it('does not take an answer that arrives after its user left', () => {
    setCacheOwner('ann');
    setCacheOwner('ben');
    writeCache('ann', { githubRepos: ['ann/app'] });
    expect(readCache()).toBeNull();
    setCacheOwner(null);
    writeCache('ben', { githubRepos: ['ben/app'] });
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
