import { useState, useCallback } from 'react';

export interface CachedData {
  connections: any[];
  githubRepos: any[];
  hostingStatuses: Record<string, any>;
  lastUpdated: string;
}

const CACHE_KEY = 'servx_cached_data';

/** The signed-in user. What is stored belongs to one user, and nobody else reads or adds to it. */
let owner: string | null = null;

const read = (): (CachedData & { owner?: string }) | null => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
};

/** Called with every change of session, before any page shows. Throws away what another user left. */
export function setCacheOwner(userId: string | null): void {
  owner = userId;
  if (!userId || read()?.owner !== userId) localStorage.removeItem(CACHE_KEY);
}

export function readCache(): CachedData | null {
  const stored = read();
  return owner && stored?.owner === owner ? stored : null;
}

/** An answer can arrive after its user has left: it is not stored then. */
export function writeCache(userId: string | null, newData: Partial<CachedData>): void {
  if (!userId || userId !== owner) return;
  const updated = {
    connections: [],
    githubRepos: [],
    hostingStatuses: {},
    ...readCache(),
    ...newData,
    lastUpdated: new Date().toISOString(),
    owner: userId,
  };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Storage is full or blocked; the page still works, it only starts empty next time
  }
}

export function useLocalCache() {
  const [data, setData] = useState<CachedData | null>(readCache);
  const userId = owner;

  const updateCache = useCallback(
    (newData: Partial<CachedData>) => {
      writeCache(userId, newData);
      setData(readCache());
    },
    [userId]
  );

  return { data, updateCache };
}
