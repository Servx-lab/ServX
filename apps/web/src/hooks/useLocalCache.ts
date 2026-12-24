import { useState, useCallback } from 'react';

export interface CachedData {
  connections: any[];
  githubRepos: any[];
  hostingStatuses: Record<string, any>;
  vercelStatus?: any;
  renderStatus?: any;
  lastUpdated: string;
}

const CACHE_KEY = 'servx_cached_data';

function readCache(): CachedData | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function useLocalCache() {
  const [data, setData] = useState<CachedData | null>(readCache);

  const updateCache = useCallback((newData: Partial<CachedData>) => {
    // Merge into what is stored now: each component holds its own copy, which another one may have outdated
    const updated: CachedData = {
      connections: [],
      githubRepos: [],
      hostingStatuses: {},
      ...readCache(),
      ...newData,
      lastUpdated: new Date().toISOString(),
    };
    setData(updated);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
    } catch {
      // Storage is full or blocked; the page still works, it only starts empty next time
    }
  }, []);

  const clearCache = useCallback(() => {
    localStorage.removeItem(CACHE_KEY);
    setData(null);
  }, []);

  return { data, updateCache, clearCache };
}
