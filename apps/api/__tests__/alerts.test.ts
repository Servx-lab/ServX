import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';
import crypto from 'crypto';
import { frontendUrl } from '@servx/config';

process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);

type Row = Record<string, any>;
let db: Record<string, Row[]> = {};
const KEYS: Record<string, string[]> = { alert_messages: ['channel_id', 'run_id'] };

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((row: Row) => boolean)[] = [];
      let change: Row | null = null;
      let remove = false;
      let answer: Row[] | null = null;
      const run = () => {
        const all = (db[table] ??= []);
        const hits = answer ?? all.filter((row) => filters.every((f) => f(row)));
        if (change) hits.forEach((row) => Object.assign(row, change));
        if (remove) db[table] = all.filter((row) => !hits.includes(row));
        return { data: structuredClone(hits), error: null };
      };
      const one = async () => ({ ...run(), data: run().data[0] ?? null });
      const query: any = {
        select: () => query,
        order: () => query,
        eq: (k: string, v: unknown) => (filters.push((row) => row[k] === v), query),
        in: (k: string, v: unknown[]) => (filters.push((row) => v.includes(row[k])), query),
        not: (k: string, _is: string, v: unknown) => (filters.push((row) => row[k] !== v), query),
        // Only as "column.eq.value,column.eq.value"
        or: (text: string) => {
          const pairs = text.split(',').map((part) => part.split('.eq.'));
          return filters.push((row) => pairs.some(([k, v]) => row[k] === v)), query;
        },
        lt: (k: string, v: string) => (filters.push((row) => row[k] < v), query),
        update: (row: Row) => ((change = row), query),
        delete: () => ((remove = true), query),
        insert: (row: Row) => {
          answer = [{ id: crypto.randomUUID(), tell_fixed: true, tell_previews: false, enabled: true, error: null, since: new Date().toISOString(), ...row }];
          (db[table] ??= []).push(...answer);
          return query;
        },
        upsert: (rows: Row[]) => {
          const all = (db[table] ??= []);
          answer = rows.filter((row) => !all.some((old) => KEYS[table].every((k) => old[k] === row[k])));
          all.push(...answer.map((row) => Object.assign(row, { created_at: new Date().toISOString() })));
          return query;
        },
        maybeSingle: one,
        single: one,
        then: (resolve: (result: unknown) => void) => resolve(run()),
      };
      return query;
    },
  },
}));

import { alertUser } from '../src/domains/alerts/deliver';
import { addChannel, listChannels, removeChannel, testChannel, updateChannel } from '../src/domains/alerts/service';
import { compose, duration, forDiscord, forSlack, forTelegram, forWebhook } from '../src/domains/alerts/message';
import { WENT_BACK, WORKS_AGAIN, type IncidentRow } from '../src/domains/automedic/incidents';

const SAM = 'sam';
const SLACK = 'https://hooks.slack.com/services/T000/B000/secretXYZ9';
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

let sent: { url: string; body: any }[];
/** What the services answer, one after the other; then "ok". */
let answers: { status: number; data?: any; headers?: Row }[];
const post = jest.spyOn(axios, 'post');

beforeEach(() => {
  db = {};
  sent = [];
  answers = [];
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  post.mockImplementation((async (url: string, body: any) => {
    sent.push({ url, body });
    return { status: 200, data: 'ok', headers: {}, ...answers.shift() };
  }) as any);
});

const failure = (run: string, over: Partial<IncidentRow> = {}, metadata: Row = {}): IncidentRow => ({
  id: `DEP-x-${run}`,
  user_id: SAM,
  connection_id: null,
  method: 'DEPLOY',
  timestamp: ago(1),
  status: 'ACTIVE',
  path: 'github - shop › Tests',
  error_message: 'Deployment failed: no reason given',
  diagnosis: 'Package "left-pad" is missing.',
  ...over,
  metadata: {
    source: 'github', runId: run, group: 'shop run 1 main', name: 'shop › Tests', detectedAt: new Date().toISOString(), production: true,
    repo: 'sam/shop', sha: `${run}abcdef0`, branch: 'main', diagnosis: { kind: 'module', file: 'src/cart.ts', line: 4, fileUrl: 'https://github.com/sam/shop/blob/x/src/cart.ts#L4', readInMs: 9 },
    ...metadata,
  },
});
const add = (...rows: IncidentRow[]) => (db.incidents ??= []).push(...rows);
const fix = (run: string, how = WORKS_AGAIN) => {
  const row = db.incidents.find((r) => r.metadata.runId === run)!;
  row.status = 'RESOLVED';
  row.metadata.fixed = { at: new Date(Date.parse(row.timestamp) + 12 * MINUTE).toISOString(), how, sha: 'f1xed00aa' };
};
/** Connects a channel that was there before the failures. */
async function connect(body: Row = {}, uid = SAM) {
  const channel = await addChannel(uid, { kind: 'slack', url: SLACK, ...body });
  row(channel.id).since = ago(60);
  sent = [];
  return channel;
}
const row = (id: string) => db.alert_channels.find((c) => c.id === id)!;
/** As if the last message and the last attempt were long ago. */
const later = () => {
  for (const c of db.alert_channels) if (c.last_sent_at) c.last_sent_at = ago(5);
  for (const m of db.alert_messages ?? []) m.next_try = ago(0.01);
};
const texts = () => sent.map(({ body }) => JSON.stringify(body));

describe('telling about failures', () => {
  it('tells a failure once, and once that it works again', async () => {
    await connect();
    add(failure('1'));
    await alertUser(SAM);
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(SLACK);
    expect(texts()[0]).toMatch(/shop › Tests failed.*left-pad.*src\/cart\.ts:4/);

    later();
    fix('1');
    await alertUser(SAM);
    later();
    await alertUser(SAM);
    expect(sent).toHaveLength(2);
    expect(texts()[1]).toMatch(/shop › Tests works again.*broken for 12 minutes/);
  });

  it('says that an earlier version is online after a rollback', async () => {
    await connect();
    add(failure('1'));
    await alertUser(SAM);
    later();
    fix('1', WENT_BACK);
    await alertUser(SAM);
    expect(texts()[1]).toMatch(/works again.*An earlier version was put online again\./);
  });

  it('sends one message for two rounds at the same time', async () => {
    await connect();
    add(failure('1'));
    await Promise.all([alertUser(SAM), alertUser(SAM), alertUser(SAM)]);
    expect(sent).toHaveLength(1);
  });

  it('leaves a message to the server that took it first', async () => {
    const { id } = await connect();
    add(failure('1'));
    db.alert_messages = [{ channel_id: id, run_id: '1', user_id: 'another server, seen too late', state: 'waiting' }];
    await alertUser(SAM);
    expect(sent).toHaveLength(0);
  });

  it('puts failures that come together into one message, and collects what follows within a minute', async () => {
    await connect();
    add(...['1', '2', '3', '4', '5', '6', '7'].map((n) => failure(n, {}, { group: n, name: `job ${n}` })));
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
    expect(texts()[0]).toMatch(/7 deployments or pipelines failed.*and 2 more/);
    add(failure('8', {}, { group: '8', name: 'job 8' }), failure('9', {}, { group: '9', name: 'job 9' }));
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
    later();
    await alertUser(SAM);
    expect(sent).toHaveLength(2);
    expect(texts()[1]).toMatch(/2 deployments or pipelines failed/);
  });

  it('waits a moment for the cause, but not for long', async () => {
    await connect();
    add(failure('1', {}, { diagnosis: undefined }));
    await alertUser(SAM);
    expect(sent).toHaveLength(0);
    db.incidents[0].metadata.detectedAt = ago(0.6);
    await alertUser(SAM);
    expect(texts()[0]).toMatch(/no reason given/);
  });

  it('is quiet about what is no news', async () => {
    const { id } = await connect();
    add(failure('preview', {}, { production: false, group: 'p' }));
    add(failure('old', { timestamp: ago(25 * 60) }, { group: 'o' }));
    add(failure('before the channel', {}, { detectedAt: ago(61), group: 'b' }));
    add(failure('fixed already', { status: 'RESOLVED' }, { group: 'f' }));
    await alertUser(SAM);
    expect(sent).toHaveLength(0);
    await updateChannel(SAM, id, { tellPreviews: true });
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
  });

  it('is quiet when the same commit fails again, and tells when the next commit fails too', async () => {
    await connect();
    add(failure('1', { timestamp: ago(3) }, { sha: 'aaa' }));
    await alertUser(SAM);
    later();
    add(failure('2', { timestamp: ago(2) }, { sha: 'aaa' }));
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
    add(failure('3', { timestamp: ago(1) }, { sha: 'bbb' }));
    await alertUser(SAM);
    expect(sent).toHaveLength(2);
    // The same thing works again once, however often it had failed
    later();
    ['1', '2', '3'].forEach((run) => fix(run));
    await alertUser(SAM);
    expect(sent).toHaveLength(3);
    expect(texts()[2].match(/works again/g)!.length).toBeLessThanOrEqual(2); // title, and the text for notifications
    expect(texts()[2]).toMatch(/12 minutes/);
  });

  it('tells a deployment once when GitHub and the hosting account both report it', async () => {
    await connect();
    add(failure('dep-1'));
    await alertUser(SAM);
    db.incidents = [failure('dep-1', { id: 'DEP-account-dep-1', connection_id: 'account' })];
    later();
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
  });

  it('does not say "works again" when an incident was only closed, or when the user does not want it', async () => {
    const { id } = await connect();
    add(failure('1'), failure('2', {}, { group: 'b' }));
    await alertUser(SAM);
    later();
    fix('1', 'You closed it.');
    await alertUser(SAM);
    await updateChannel(SAM, id, { tellFixed: false });
    fix('2');
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
  });

  it("never tells one user's failure to another", async () => {
    await connect();
    await connect({ url: 'https://hooks.slack.com/services/T111/B111/other' }, 'bob');
    add(failure('1'));
    await alertUser('bob');
    expect(sent).toHaveLength(0);
    await alertUser(SAM);
    expect(sent.map((s) => s.url)).toEqual([SLACK]);
  });

  it('tells the owner of a repository about its packages, and nobody else', async () => {
    await connect();
    await connect({ url: 'https://hooks.slack.com/services/T111/B111/other' }, 'bob');
    const row = { watch_id: 'w1', user_id: SAM, package: 'lodash', summary: 'Injection', severity: 'high', malware: false, hidden_at: null, ended_at: null, package_watches: { repo: 'me/shop' }, installed: [{ version: '4.17.15', upgrade: '4.18.1', left: 0 }] };
    const news = new Date(Date.now() + 1000).toISOString();
    db.package_findings = [{ ...row, news_at: news }, { ...row, package: 'quiet', news_at: null }];
    await alertUser('bob');
    expect(sent).toHaveLength(0);
    await alertUser(SAM);
    await alertUser(SAM);
    expect(sent.map((s) => s.url)).toEqual([SLACK]);
    expect(JSON.stringify(sent[0].body)).toContain('shop: lodash has a known hole');
    expect(JSON.stringify(sent[0].body)).not.toContain('quiet');
  });
});

describe('when a message does not arrive', () => {
  it('tries again later, and says why on the page', async () => {
    await connect();
    add(failure('1'));
    answers = [{ status: 503 }];
    await alertUser(SAM);
    expect((await listChannels(SAM))[0]).toMatchObject({ enabled: true, error: 'Slack has a problem of its own (503).' });
    await alertUser(SAM);
    expect(sent).toHaveLength(1); // not before its time
    later();
    await alertUser(SAM);
    expect(sent).toHaveLength(2);
    expect((await listChannels(SAM))[0].error).toBeNull();
  });

  it('gives up after five attempts', async () => {
    await connect();
    add(failure('1'));
    answers = Array.from({ length: 9 }, () => ({ status: 500 }));
    for (let i = 0; i < 9; i++) {
      await alertUser(SAM);
      later();
    }
    expect(sent).toHaveLength(5);
  });

  it('waits as long as the service asks', async () => {
    await connect();
    add(failure('1'));
    answers = [{ status: 429, data: { retry_after: 300 } }];
    await alertUser(SAM);
    expect(Date.parse(db.alert_messages[0].next_try) - Date.now()).toBeGreaterThan(290_000);
  });

  it('switches a channel off when its address is gone, and starts afresh when it is switched on again', async () => {
    const { id } = await connect();
    add(failure('1'));
    answers = [{ status: 404, data: 'no_service' }];
    await alertUser(SAM);
    expect((await listChannels(SAM))[0]).toMatchObject({ enabled: false, error: expect.stringMatching(/any more/) });
    later();
    await alertUser(SAM);
    await updateChannel(SAM, id, { enabled: true });
    await alertUser(SAM);
    expect(sent).toHaveLength(1);
  });
});

describe('connecting a channel', () => {
  it('sends a first message, stores the address encrypted and never gives it back', async () => {
    const channel = await addChannel(SAM, { kind: 'slack', url: SLACK, name: '  #alerts ' });
    expect(texts()[0]).toMatch(/ServX is connected/);
    expect(channel).toMatchObject({ name: '#alerts', hint: '…XYZ9', enabled: true });
    expect(JSON.stringify([db, channel, await listChannels(SAM)])).not.toContain('secretXYZ9');
  });

  it('stores nothing when the first message does not arrive', async () => {
    answers = [{ status: 404 }];
    await expect(addChannel(SAM, { kind: 'slack', url: SLACK })).rejects.toThrow(/does not accept/);
    expect(db.alert_channels).toEqual([]);
  });

  it.each([
    ['slack', 'https://hooks.slack.com.evil.example/services/T0/B0/x'],
    ['slack', 'https://hooks.slack.com:8443/services/T0/B0/x'],
    ['slack', 'http://hooks.slack.com/services/T0/B0/x'],
    ['discord', 'https://discord.com/api/users/@me'],
    ['webhook', 'http://example.com/hook'],
    ['webhook', 'https://127.0.0.1/hook'],
    ['webhook', 'https://0x7f000001/hook'],
    ['webhook', 'https://[::1]/hook'],
    ['webhook', 'https://169.254.169.254/latest'],
    ['webhook', 'https://sam:pw@example.com/hook'],
    ['webhook', 'no address'],
    ['toString', SLACK],
  ])('refuses %s %s without sending anything', async (kind, url) => {
    await expect(addChannel(SAM, { kind, url })).rejects.toMatchObject({ statusCode: 422 });
    expect(sent).toHaveLength(0);
  });

  it('never follows a redirect and checks every name it connects to', async () => {
    await addChannel(SAM, { kind: 'webhook', url: 'https://example.com/hook?key=1' });
    const options = post.mock.calls.at(-1)![2] as any;
    expect(options.maxRedirects).toBe(0);
    await expect(new Promise((resolve, reject) => options.httpsAgent.options.lookup('localhost', {}, (e: any, a: any) => (e ? reject(e) : resolve(a))))).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
  });

  it('refuses the same channel twice, and more than ten', async () => {
    await connect();
    await expect(connect()).rejects.toThrow(/connected already/);
    for (let i = 1; i < 10; i++) await connect({ url: `${SLACK}${i}` });
    await expect(connect({ url: `${SLACK}11` })).rejects.toThrow(/up to 10/);
  });

  const KEY = `123456:${'k'.repeat(35)}`;
  it('finds the Telegram chat by the last message written to the bot', async () => {
    answers = [
      { status: 200, data: { ok: true, result: { username: 'shop_bot' } } },
      { status: 200, data: { ok: true, result: [{ message: { chat: { id: 7, first_name: 'Sam' } } }, { my_chat_member: { chat: { id: -100, title: 'Ops' } } }] } },
    ];
    expect(await addChannel(SAM, { kind: 'telegram', token: KEY })).toMatchObject({ name: 'Ops', hint: '@shop_bot' });
    expect(sent.at(-1)).toMatchObject({ url: `https://api.telegram.org/bot${KEY}/sendMessage`, body: { chat_id: '-100' } });
  });

  it('says what to do when nobody wrote to the bot yet', async () => {
    answers = [{ status: 200, data: { ok: true, result: { username: 'shop_bot' } } }, { status: 200, data: { ok: true, result: [] } }];
    await expect(addChannel(SAM, { kind: 'telegram', token: KEY })).rejects.toThrow(/Write any message to @shop_bot/);
  });

  it("does not find, change, test or delete someone else's channel", async () => {
    const { id } = await connect();
    expect(await listChannels('bob')).toEqual([]);
    for (const attempt of [updateChannel('bob', id, { enabled: false }), testChannel('bob', id), removeChannel('bob', id)]) {
      await expect(attempt).rejects.toMatchObject({ statusCode: 404 });
    }
    expect(sent).toHaveLength(0);
    expect(row(id).enabled).toBe(true);
  });
});

describe('the text', () => {
  const nasty = compose('failed', [
    failure('1', { diagnosis: '<!channel> a & b <script>' }, { name: '*x* [y](z)', commit: { sha: 'abcdef012', message: '@everyone <b>', author: 'mallory', url: 'https://github.com/c', date: '' }, diagnosis: { kind: 'x', file: 'app/(shop)/a.ts', fileUrl: 'https://github.com/app/(shop)/a.ts', readInMs: 1 } }),
  ]);

  it('cannot be used to call people or to add markup', () => {
    expect(JSON.stringify(forSlack(nasty))).not.toMatch(/<!channel>|<script>/);
    expect(forTelegram(nasty, '1').text).toContain('&lt;script&gt;');
    const discord = forDiscord(nasty);
    expect(discord.allowed_mentions).toEqual({ parse: [] });
    expect(discord.embeds[0].description).toContain('\\*x\\* \\[y\\]\\(z\\)');
    expect(discord.embeds[0].description).toContain('app/%28shop%29/a.ts)');
  });

  it('stays within what the services accept', () => {
    const long = 'x'.repeat(9000);
    const rows = Array.from({ length: 9 }, (_, i) => failure(String(i), { diagnosis: long }, { name: long, branch: long, commit: { sha: long, message: long, author: long, url: `https://github.com/${'c'.repeat(80)}`, date: '' } }));
    const message = compose('failed', rows);
    expect(Math.max(...forSlack(message).blocks.map((b) => b.text.text.length))).toBeLessThan(3000);
    expect(forDiscord(message).embeds[0].description.length).toBeLessThan(4096);
    expect(forTelegram(message, '1').text.replace(/<[^>]+>/g, '').length).toBeLessThan(4096);
  });

  it('gives programs the facts', () => {
    expect(forWebhook(compose('failed', [failure('1')]))).toMatchObject({
      event: 'failed',
      incidents: [{ name: 'shop › Tests', source: 'GitHub', branch: 'main', cause: 'Package "left-pad" is missing.', place: { text: 'src/cart.ts:4' } }],
    });
  });

  it.each([
    [{ FRONTEND_URL: 'http://localhost:8080, https://servx.example/' }, 'https://servx.example'],
    [{ FRONTEND_URL: 'http://localhost:8080', RENDER: 'true' }, 'https://servx.vercel.app'],
    [{ FRONTEND_URL: 'http://localhost:8080' }, 'http://localhost:8080'],
    [{}, 'http://localhost:5173'],
  ])('links to a website the reader can open: %j', (env, url) => {
    expect(frontendUrl(env)).toBe(url);
  });

  it('says how long something was broken', () => {
    expect([10_000, 60 * MINUTE, 95 * MINUTE, 50 * 60 * MINUTE].map(duration)).toEqual(['1 minute', '1 hour', '1 hour 35 minutes', '2 days']);
  });
});
