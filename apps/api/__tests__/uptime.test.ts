import http from 'http';
import type { AddressInfo } from 'net';

import { compose } from '../src/domains/alerts/message';
import { plan, type Channel } from '../src/domains/alerts/plan';
import { checkAddress, type Result } from '../src/domains/uptime/check';
import { asIncident, type EventRow } from '../src/domains/uptime/events';
import { AGAIN, EVERY, judge, type Monitor } from '../src/domains/uptime/judge';
import { readAddress } from '../src/domains/uptime/service';
import { lastDeployment } from '../src/domains/uptime/watch';

jest.mock('../src/utils/supabaseAdmin', () => ({ supabaseAdmin: {} }));
// The sites of these tests are on this machine
jest.mock('../src/utils/publicNetwork', () => ({
  ...jest.requireActual('../src/utils/publicNetwork'),
  publicLookup: (host: string, options: any, callback: any) => {
    if (host === 'gone.test') return callback(Object.assign(new Error('x'), { code: 'ENOTFOUND' }));
    return options.all ? callback(null, [{ address: '127.0.0.1', family: 4 }]) : callback(null, '127.0.0.1', 4);
  },
}));

const NOW = Date.parse('2026-12-26T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

const monitor = (part: Partial<Monitor> = {}): Monitor => ({
  id: 'm1', user_id: 'u1', url: 'https://shop.test/', name: 'Shop', expect_status: null, expect_text: null, enabled: true, state: 'up', streak: 0,
  failing_since: null, next_check: iso(NOW), checked_at: null, answer_ms: null, status: null, reason: null, cert_expires: null, ...part,
});
const good: Result = { ok: true, ms: 120, status: 200, reason: null, network: false, certExpires: null, certDays: 90 };
const bad: Result = { ...good, ok: false, status: 502, reason: 'The site answers with error 502.' };
const after = (m: Monitor, result: Result, now: number) => {
  const judged = judge(m, result, now);
  return { ...judged, monitor: { ...m, ...judged.set } };
};

describe('what a check means', () => {
  it('is sure after two failures in a row, and dates the outage from the first', () => {
    const first = after(monitor(), bad, NOW);
    expect(first).toMatchObject({ change: null, events: [], set: { state: 'up', streak: 1, next_check: iso(NOW + AGAIN) } });
    const second = after(first.monitor, bad, NOW + AGAIN);
    expect(second).toMatchObject({ change: 'down', set: { state: 'down', streak: 0, answer_ms: null, next_check: iso(NOW + AGAIN + EVERY) } });
    expect(second.events).toEqual([{ id: `m1-down-${NOW}`, kind: 'down', started_at: iso(NOW), reason: bad.reason }]);
    // The next one names the same outage
    const third = after(second.monitor, bad, NOW + 2 * EVERY);
    expect(third.change).toBeNull();
    expect(third.events[0].id).toBe(second.events[0].id);
  });

  it('forgets a single failure', () => {
    const { monitor: unsure } = after(monitor(), bad, NOW);
    expect(after(unsure, good, NOW + AGAIN)).toMatchObject({ change: null, events: [], set: { state: 'up', streak: 0, failing_since: null, reason: null } });
  });

  it('is up again after two answers in a row', () => {
    const down = monitor({ state: 'down', failing_since: iso(NOW - DAY) });
    const first = after(down, good, NOW);
    expect(first).toMatchObject({ change: null, set: { state: 'down', streak: 1, failing_since: down.failing_since } });
    expect(first.fixed).not.toContain('down');
    // One answer in between does not make it a new outage
    expect(after(first.monitor, bad, NOW + AGAIN).events[0].id).toBe(`m1-down-${NOW - DAY}`);
    expect(after(first.monitor, good, NOW + AGAIN)).toMatchObject({ change: 'up', fixed: ['down'], set: { state: 'up', failing_since: null } });
  });

  it('takes the first answer of a new address, but not its first failure', () => {
    expect(judge(monitor({ state: 'waiting' }), good, NOW)).toMatchObject({ change: null, set: { state: 'up' } });
    const first = after(monitor({ state: 'waiting' }), bad, NOW);
    expect(first).toMatchObject({ change: null, set: { state: 'waiting' } });
    expect(after(first.monitor, bad, NOW + AGAIN).change).toBe('down');
  });

  it.each([
    [15, null], [14, 14], [9, 14], [7, 7], [2, 7], [1, 1], [0.2, 1],
  ])('warns once per step before a certificate ends: %s days', (days, step) => {
    const ends = new Date(NOW + days * DAY);
    const { events, fixed } = judge(monitor(), { ...good, certExpires: ends }, NOW);
    expect(events.map((e) => e.id)).toEqual(step ? [`m1-cert-${ends.getTime()}-${step}`] : []);
    expect(fixed.includes('certificate')).toBe(!step);
  });

  it('knows certificates that are made for a few days only', () => {
    const steps = (left: number) => judge(monitor(), { ...good, certExpires: new Date(NOW + left * DAY), certDays: 6 }, NOW).events.length;
    expect([5, 2, 0.9].map(steps)).toEqual([0, 0, 1]);
  });

  it('does not end a certificate warning when the certificate could not be read', () => {
    expect(judge(monitor(), bad, NOW).fixed).toEqual(['down']);
  });
});

describe('looking at an address', () => {
  let server: http.Server;
  let base: string;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const [, status = '200'] = /^\/(\d+)/.exec(req.url!) ?? [];
      if (req.url === '/hang-up') return void req.socket.destroy();
      if (req.url === '/inside') return void res.writeHead(302, { location: 'http://10.0.0.5/' }).end();
      if (req.url === '/round') return void res.writeHead(302, { location: '/round' }).end();
      if (req.url === '/moved') return void res.writeHead(301, { location: '/200' }).end();
      res.writeHead(Number(status)).end('<h1>Welcome</h1>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://shop.test:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  const look = (path: string, expected: Partial<Monitor> = {}) => checkAddress({ expect_status: null, expect_text: null, ...expected, url: path.startsWith('http') ? path : base + path });

  it.each([
    ['/200', {}], ['/204', {}], ['/moved', {}], ['/401', { expect_status: 401 }], ['/moved', { expect_status: 301 }], ['/200', { expect_text: 'Welcome' }],
  ])('works: %s %j', async (path, expected) => {
    expect(await look(path, expected)).toMatchObject({ ok: true, reason: null });
  });

  it.each([
    ['/500', {}, /error 500/], ['/404', {}, /not found \(404\)/], ['/403', {}, /refuses ServX \(403\)/], ['/200', { expect_status: 401 }, /200 instead of 401/],
    ['/200', { expect_text: 'Goodbye' }, /does not contain "Goodbye"/], ['/round', {}, /more than 5 times/], ['/inside', {}, /10\.0\.0\.5 does not lead to an address on the public internet/],
  ])('does not work: %s %j', async (path, expected, reason) => {
    expect(await look(path, expected)).toMatchObject({ ok: false, network: false, reason: expect.stringMatching(reason) });
  });

  it.each([['/hang-up', /ended the connection/], ['http://gone.test/', /gone\.test was not found/], ['http://shop.test:1/', /refuses the connection/]])(
    'may be the fault of our own network: %s', async (path, reason) => {
      expect(await look(path)).toMatchObject({ ok: false, network: true, status: null, reason: expect.stringMatching(reason) });
    });
});

describe('addresses', () => {
  it.each([['shop.com', 'https://shop.com/'], [' HTTP://Shop.com:8080/a?b=1#c ', 'http://shop.com:8080/a?b=1'], ['https://1.1.1.1', 'https://1.1.1.1/']])('reads %s', (input, url) => {
    expect(readAddress(input).href).toBe(url);
  });
  it.each(['', 'shop', 'ftp://shop.com', 'javascript:alert(1)', 'https://me:key@shop.com', 'http://localhost:3000', 'http://127.1', 'http://0x7f000001', 'http://192.168.1.1', 'http://[::ffff:10.0.0.1]', 'https://db.internal', `https://shop.com/${'a'.repeat(500)}`])(
    'refuses %s', (input) => {
      expect(() => readAddress(input)).toThrow();
    });
});

describe('what the user is told', () => {
  const event = (part: Partial<EventRow> = {}): EventRow => ({
    id: 'm1-down-1', monitor_id: 'm1', user_id: 'u1', kind: 'down', started_at: iso(NOW - 60_000), noticed_at: iso(NOW - 30_000), reason: 'The site answers with error 502.',
    deployment: {}, ended_at: null, ended_how: null, monitors: { name: 'Shop' }, ...part,
  });
  const channel: Channel = { id: 'c1', user_id: 'u1', since: iso(NOW - DAY), last_sent_at: null, tell_fixed: true, tell_previews: false };
  const told = { channel_id: 'c1', run_id: 'm1-down-1', thing: 'm1 down', sha: null, state: 'told' as const, attempts: 0, next_try: iso(NOW - 1) };

  it('waits a moment for the last deployment, and tells it', () => {
    expect(plan(channel, [asIncident(event({ deployment: null, noticed_at: iso(NOW - 1000) }))], [], NOW).failed).toHaveLength(0);
    const row = asIncident(event({ deployment: { name: 'shop', at: iso(NOW - 180_000), sha: 'abcdef1234', message: 'New cart', url: 'https://github.com/a/b/commit/abcdef1234' } }));
    expect(plan(channel, [row], [], NOW).failed).toHaveLength(1);
    expect(compose('failed', [row])).toMatchObject({ title: 'Shop is down', items: [{ cause: 'The site answers with error 502.', liveBefore: '2 minutes', commit: { sha: 'abcdef1234' }, source: 'Uptime' }] });
    expect(compose('failed', [row]).url).toMatch(/\/uptime\?address=m1$/);
  });

  it('says when it is up again, but not when the user paused it', () => {
    const fixed = asIncident(event({ ended_at: iso(NOW), ended_how: 'fixed' }));
    expect(plan(channel, [fixed], [told], NOW).fixed).toHaveLength(1);
    expect(compose('fixed', [fixed])).toMatchObject({ title: 'Shop is up again', items: [{ brokenFor: '1 minute' }] });
    expect(plan(channel, [asIncident(event({ ended_at: iso(NOW), ended_how: 'stopped' }))], [told], NOW)).toMatchObject({ fixed: [], over: [told] });
  });

  it('warns about a certificate again at the next step', () => {
    const warning = (id: string) => asIncident(event({ id, kind: 'certificate', reason: 'The certificate ends on 2 January 2027, in 7 days.', deployment: null }));
    const before = { ...told, run_id: 'm1-cert-1-14', thing: 'm1 certificate', sha: 'm1-cert-1-14' };
    const { failed } = plan(channel, [warning('m1-cert-1-14'), warning('m1-cert-1-7')], [before], NOW);
    expect(failed.map((f) => f.row.id)).toEqual(['m1-cert-1-7']);
    expect(compose('failed', [failed[0].row]).title).toBe('The certificate of Shop ends soon');
  });

  it('names a mix of things', () => {
    const run = { ...asIncident(event()), metadata: { source: 'github', name: 'shop › Tests' } };
    expect(compose('failed', [asIncident(event()), asIncident(event())])).toMatchObject({ title: '2 addresses need attention', url: expect.stringMatching(/\/uptime$/) });
    expect(compose('failed', [asIncident(event()), run]).title).toBe('2 things need attention');
    expect(compose('failed', [run, run]).title).toBe('2 deployments or pipelines failed');
  });

  it('finds what went live on the address in the day before', () => {
    const deployment = (id: string, ago: number, part = {}) => ({ id, serviceId: 's1', state: 'READY', created: NOW - ago, sha: id, ...part });
    const account: any = {
      services: [{ id: 's1', url: 'https://shop.test' }, { id: 's2', url: 'https://other.test' }],
      deployments: [
        deployment('later', -1000), deployment('failed', 1000, { state: 'ERROR' }), deployment('preview', 2000, { production: false }), deployment('other', 3000, { serviceId: 's2' }),
        deployment('right', 4000), deployment('older', 5000),
      ],
    };
    expect(lastDeployment([account], 'https://shop.test/health', NOW)?.sha).toBe('right');
    expect(lastDeployment([account], 'https://shop.test/', NOW + 2 * DAY)).toBeNull();
    expect(lastDeployment([account], 'https://unknown.test/', NOW)).toBeNull();
  });
});
