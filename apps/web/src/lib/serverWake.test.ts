import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createServerWake, serverWasAway } from './serverWake';

describe('createServerWake', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('says nothing when the server answers at once', async () => {
    const server = createServerWake(async () => true);
    const seen = vi.fn();
    server.subscribe(seen);
    expect(await server.wake()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen).not.toHaveBeenCalled();
  });

  it('reports waking while the server starts, with one ping loop for all callers', async () => {
    let up = false;
    const ping = vi.fn(async () => up);
    const server = createServerWake(ping);
    const waits = [server.wake(), server.wake()];
    await vi.advanceTimersByTimeAsync(4_000);
    expect(server.getState()).toBe('waking');
    expect(ping).toHaveBeenCalledTimes(2);
    up = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await Promise.all(waits)).toEqual([true, true]);
    expect(server.getState()).toBe('ok');
  });

  it('gives up, then recovers as soon as anything answers', async () => {
    const server = createServerWake(async () => false);
    const wait = server.wake();
    await vi.advanceTimersByTimeAsync(160_000);
    expect(await wait).toBe(false);
    expect(server.getState()).toBe('down');
    server.answered();
    expect(server.getState()).toBe('ok');
  });

  it('pings again only after a long quiet time', async () => {
    const ping = vi.fn(async () => true);
    const server = createServerWake(ping);
    server.wakeIfQuiet();
    await vi.advanceTimersByTimeAsync(0);
    server.wakeIfQuiet();
    expect(ping).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    server.wakeIfQuiet();
    expect(ping).toHaveBeenCalledTimes(2);
  });
});

describe('serverWasAway', () => {
  it('tells a sleeping server from one that refused', () => {
    expect(serverWasAway({ code: 'ERR_NETWORK' })).toBe(true);
    expect(serverWasAway({ response: { status: 502, data: '<html>' } })).toBe(true);
    expect(serverWasAway({ response: { status: 503, data: { error: 'BACKUP_NOT_CONFIGURED' } } })).toBe(false);
    expect(serverWasAway({ response: { status: 401, data: {} } })).toBe(false);
    expect(serverWasAway({ code: 'ERR_CANCELED' })).toBe(false);
  });
});
