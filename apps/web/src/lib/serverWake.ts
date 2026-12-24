import { useSyncExternalStore } from 'react';

/**
 * The API runs on a plan that sleeps after about 15 quiet minutes and needs up to a minute or two to start.
 * This wakes it as early as possible and tells the console when that is what everyone is waiting for.
 */
export type ServerState = 'ok' | 'waking' | 'down';

const AWAKE_FOR_MS = 10 * 60_000;
const SHOW_AFTER_MS = 3_000;
const GIVE_UP_AFTER_MS = 150_000;
const RETRY_EVERY_MS = 3_000;
const REST_AFTER_FAILURE_MS = 15_000;

export function createServerWake(ping: () => Promise<boolean>) {
  let state: ServerState = 'ok';
  let lastAnswer = -Infinity;
  let lastFailure = -Infinity;
  let waking: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: ServerState) => {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  };

  const run = async (): Promise<boolean> => {
    const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
    const notice = setTimeout(() => state === 'ok' && set('waking'), SHOW_AFTER_MS);
    try {
      while (Date.now() < giveUpAt) {
        if (await ping().catch(() => false)) {
          lastAnswer = Date.now();
          set('ok');
          return true;
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY_MS));
      }
      lastFailure = Date.now();
      set('down');
      return false;
    } finally {
      clearTimeout(notice);
    }
  };

  /** Shared by every caller: one ping loop, however many requests are waiting. */
  const wake = (): Promise<boolean> => {
    if (!waking) {
      if (Date.now() - lastFailure < REST_AFTER_FAILURE_MS) return Promise.resolve(false);
      waking = run().finally(() => (waking = null));
    }
    return waking;
  };

  return {
    wake,
    /** Call before a request: pings only when the server has been quiet long enough to be asleep. */
    wakeIfQuiet: () => {
      if (Date.now() - lastAnswer > AWAKE_FOR_MS) void wake();
    },
    /** Any answer, even an error, proves the server is awake. */
    answered: () => {
      lastAnswer = Date.now();
      set('ok');
    },
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** True when a request failed because the server was not there, rather than because it said no. */
export function serverWasAway(error: { response?: { status: number; data?: unknown }; code?: string }): boolean {
  if (error.code === 'ERR_CANCELED') return false;
  if (!error.response) return error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED';
  // The host answers 502/503/504 with a page of its own; ServX always answers JSON
  return [502, 503, 504].includes(error.response.status) && typeof error.response.data !== 'object';
}

let store: ReturnType<typeof createServerWake> | null = null;
export function serverWake(baseURL?: string) {
  store ??= createServerWake(async () => {
    const res = await fetch(`${baseURL}/health`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) });
    return res.ok;
  });
  return store;
}

export function useServerState(): ServerState {
  const { subscribe, getState } = serverWake();
  return useSyncExternalStore(subscribe, getState);
}
