import { beforeEach, describe, expect, it, jest } from '@jest/globals';

// ─── Stand-ins: an in-memory database, a small DNS and a small web ───────────

type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};
let failWrites = false;

jest.mock('../src/utils/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((row: Row) => boolean)[] = [];
      let act = (rows: Row[]): any => rows.filter((r) => filters.every((f) => f(r)));
      let writes = false;
      const query: any = {
        select: () => query,
        order: () => query,
        limit: () => query,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), query),
        in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), query),
        update: (change: Row) => {
          const find = act;
          writes = true;
          act = (rows) => void find(rows).forEach((r: Row) => Object.assign(r, change));
          return query;
        },
        delete: () => {
          const find = act;
          writes = true;
          act = (rows) => {
            const hits = find(rows);
            tables[table] = rows.filter((r) => !hits.includes(r));
          };
          return query;
        },
        upsert: (list: Row[], { onConflict }: { onConflict: string }) => {
          writes = true;
          const keys = onConflict.split(',');
          act = (rows) => {
            for (const row of list) {
              const old = rows.find((r) => keys.every((k) => r[k] === row[k]));
              if (old) Object.assign(old, row);
              else rows.push({ id: `${table}-${rows.length}`, created_at: '2026-01-01', updated_at: '2026-01-01', ...row });
            }
          };
          return query;
        },
        then: (resolve: (result: unknown) => void) => {
          if (writes && failWrites) return resolve({ data: null, error: new Error('database unreachable') });
          const data = act((tables[table] ??= []));
          resolve({ data, error: null, count: data?.length });
        },
      };
      return query;
    },
  },
}));

const mockQueryDns = jest.fn<(name: string, type: string) => Promise<any>>();
const mockFollow = jest.fn<(url: string) => Promise<any[]>>();
jest.mock('../src/domains/exposure/net', () => ({
  ...(jest.requireActual('../src/domains/exposure/net') as object),
  queryDns: (name: string, type: string) => mockQueryDns(name, type),
  follow: (url: string) => mockFollow(url),
}));

import { normalizeDomain, getExposureSummary, removeDomain, runScan } from '../src/domains/exposure/service';
import { computeExposureScore } from '../src/domains/exposure/scoring';
import { checkBucket, findBuckets, judgeWeb, unpinnedScriptHosts } from '../src/domains/exposure/web';
import { judgePorts } from '../src/domains/exposure/ports';

let records: Record<string, string[]> = {};
let aliases: Record<string, string[]> = {};
let pages: Record<string, any> = {};
let logged: string[] = [];

const GOOD_HEADERS = {
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
};
const page = (url: string, headers: Row = GOOD_HEADERS, body = '', status = 200) => ({
  url: new URL(url), status, headers, body,
  certificate: url.startsWith('https') ? { error: null, expires: new Date(Date.now() + 60 * 86_400_000) } : undefined,
});
const redirect = (from: string, to: string) => page(from, { location: to }, '', 301);

/** A host with nothing wrong. */
const goodSite = (host: string) => {
  records[`${host} A`] = ['93.184.216.34'];
  pages[`https://${host}/`] = [page(`https://${host}/`)];
  pages[`http://${host}/`] = [redirect(`http://${host}/`, `https://${host}/`), page(`https://${host}/`)];
};
const goodMail = (domain: string) => {
  records[`${domain} TXT`] = ['v=spf1 -all'];
  records[`_dmarc.${domain} TXT`] = ['v=DMARC1; p=reject'];
  records[`${domain} DS`] = ['1 13 2 AB'];
  records[`${domain} CAA`] = ['0 issue "letsencrypt.org"'];
};
const keys = () => (tables.exposure_findings ?? []).filter((f) => !f.resolved).map((f) => f.dedupe_key).sort();
let user = 0;
const scan = (domain = 'acme.com', uid = `user-${user}`) => runScan(uid, 'user@test', domain);

beforeEach(() => {
  user += 1;
  tables = {};
  failWrites = false;
  records = {};
  aliases = {};
  pages = {};
  logged = [];
  goodSite('acme.com');
  goodMail('acme.com');
  mockQueryDns.mockImplementation(async (name, type) => {
    const wild = Object.keys(records).find((k) => k.startsWith('*.') && name.endsWith(k.slice(1, -2)) && type === 'A');
    const own = Object.keys(records).some((k) => k.startsWith(`${name} `)) || Boolean(aliases[name]);
    return {
      missing: aliases[name] ? !records[`${name} A`] : !own && !wild,
      records: records[`${name} ${type}`] ?? (wild && !own ? records[wild] : []),
      aliases: aliases[name] ?? [],
    };
  });
  mockFollow.mockImplementation(async (url) => {
    if (!pages[url]) throw new Error('connect ETIMEDOUT');
    return pages[url];
  });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (String(url).includes('crt.sh')) return new Response('', { status: 502 });
    return Response.json([{ dns_names: logged }]);
  });
});

describe('a scan', () => {
  it('finds nothing wrong with a well kept domain', async () => {
    const result = await scan();
    expect(keys()).toEqual([]);
    expect(result).toMatchObject({ hosts: 1, reachable: 1, skipped: 0, findings: 0, score: { score: 100, grade: 'A' } });
  });

  it('finds hosts through the certificate logs, also when one of them is down', async () => {
    goodSite('billing-7.acme.com');
    logged = ['*.acme.com', 'billing-7.acme.com', 'other.com', 'evil-acme.com'];
    await scan();
    expect(tables.exposure_assets.filter((a) => a.asset_type !== 'IP').map((a) => a.value)).toEqual(['acme.com', 'billing-7.acme.com']);
  });

  it('does not believe guessed names when every name has an address', async () => {
    records['*.acme.com A'] = ['93.184.216.99'];
    logged = ['shop.acme.com'];
    const { hosts } = await scan();
    expect(hosts).toBe(2);
  });

  it('closes findings that are fixed and keeps those that could not be checked', async () => {
    goodSite('www.acme.com');
    pages['https://acme.com/'] = [page('https://acme.com/', { ...GOOD_HEADERS, 'x-content-type-options': '' })];
    pages['https://www.acme.com/'] = [page('https://www.acme.com/', { ...GOOD_HEADERS, 'x-content-type-options': '' })];
    await scan();
    expect(keys()).toEqual(['header:acme.com:x-content-type-options', 'header:www.acme.com:x-content-type-options']);

    goodSite('acme.com');
    delete pages['https://www.acme.com/'];
    delete pages['http://www.acme.com/'];
    await scan();
    expect(keys()).toEqual(['header:www.acme.com:x-content-type-options']);
  });

  it('forgets a host that no longer exists', async () => {
    goodSite('www.acme.com');
    pages['https://www.acme.com/'] = [page('https://www.acme.com/', {})];
    await scan();
    expect(keys().length).toBeGreaterThan(0);
    delete records['www.acme.com A'];
    await scan();
    expect(keys()).toEqual([]);
    expect(tables.exposure_assets.some((a) => a.value === 'www.acme.com')).toBe(false);
  });

  it('reports a database that does not store, instead of a finished scan', async () => {
    failWrites = true;
    await expect(scan()).rejects.toThrow('database unreachable');
    failWrites = false;
    await expect(scan()).resolves.toBeTruthy();
  });

  it('runs one at a time and a limited number per hour', async () => {
    const first = scan();
    await expect(scan('other.com')).rejects.toThrow('A scan of acme.com is still running');
    expect((await getExposureSummary(`user-${user}`)).scanning).toBe('acme.com');
    await first;
    for (let i = 1; i < 20; i++) await scan();
    await expect(scan()).rejects.toMatchObject({ statusCode: 429 });
  });

  it('removes a domain with everything found on it, and nothing else', async () => {
    goodSite('second.com');
    pages['https://acme.com/'] = [page('https://acme.com/', {})];
    await scan();
    await scan('second.com');
    await removeDomain(`user-${user}`, 'acme.com');
    expect(keys().every((k) => k.includes('second.com'))).toBe(true);
    expect(tables.exposure_assets.filter((a) => a.asset_type === 'DOMAIN').map((a) => a.value)).toEqual(['second.com']);
  });

  it('only calls a category checked when something looked at it', async () => {
    await scan();
    expect((await getExposureSummary(`user-${user}`)).checkedCategories.sort()).toEqual(['dns', 'web_headers']);
  });
});

it('accepts only names a person can own', () => {
  expect(normalizeDomain(' Acme.COM. ')).toBe('acme.com');
  expect(normalizeDomain('münchen.de')).toBe('xn--mnchen-3ya.de');
  expect(normalizeDomain('acme.com/shop')).toBe('acme.com');
  expect(normalizeDomain('servx.vercel.app')).toBe('servx.vercel.app');
  for (const bad of ['', 'localhost', '127.0.0.1', '[::1]', 'github.io', 'co.uk', 'printer.internal', 'a b.com', undefined]) {
    expect(() => normalizeDomain(bad)).toThrow('Enter a domain you own');
  }
});

describe('web page checks', () => {
  const judge = (headers: Row, body = '', host = 'acme.com') =>
    judgeWeb(host, pages[`http://${host}/`], [page(`https://${host}/`, headers, body)]).map((f) => f.dedupe_key.split(':')[2]);

  it.each([
    ["script-src 'self' 'unsafe-inline'; object-src 'none'", false],
    ["script-src https:; object-src 'none'", false],
    ["script-src 'self'", false],
    ["img-src 'self'", false],
    ["script-src 'nonce-abc' 'strict-dynamic' 'unsafe-inline' https:; object-src 'none'", true],
    ["default-src 'self'", true],
    // Two policies both apply, so the strong one is enough
    ["script-src *, default-src 'none'", true],
  ])('policy %s stops injected scripts: %s', (policy, strong) => {
    expect(judge({ ...GOOD_HEADERS, 'x-frame-options': 'DENY', 'content-security-policy': policy }).includes('content-security-policy')).toBe(!strong);
  });

  it('reads a policy from the page itself, but not framing rules, which browsers ignore there', () => {
    const meta = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; frame-ancestors 'none'">`;
    expect(judge({ ...GOOD_HEADERS, 'content-security-policy': '' }, meta)).toEqual(['x-frame-options']);
  });

  it('wants headers that work, not only headers that exist', () => {
    expect(judge({ 'strict-transport-security': 'max-age=60', 'content-security-policy': "default-src 'self'", 'x-frame-options': 'ALLOWALL', 'x-content-type-options': 'yes', 'referrer-policy': 'unsafe-url' }))
      .toEqual(['strict-transport-security', 'x-frame-options', 'x-content-type-options', 'referrer-policy']);
    expect(judge({ ...GOOD_HEADERS, 'content-security-policy': "default-src 'self'", 'x-frame-options': 'DENY, DENY' })).toEqual([]);
  });

  it('judges session cookies, and leaves tokens that scripts must read alone', () => {
    expect(judge({ ...GOOD_HEADERS, 'set-cookie': ['sessionid=1; Path=/'] })).toEqual(['cookie-session-secure', 'cookie-session-httponly']);
    expect(judge({ ...GOOD_HEADERS, 'set-cookie': ['csrftoken=1; Secure', 'sessionid=1; secure; httponly'] })).toEqual([]);
  });

  it('notices a site that lets every origin read signed-in answers', () => {
    const origin = 'https://servx-scan.example';
    expect(judge({ ...GOOD_HEADERS, 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' })).toEqual(['cors']);
    expect(judge({ ...GOOD_HEADERS, 'access-control-allow-origin': '*' })).toEqual([]);
  });

  it('leaves the page of another host to that host', () => {
    const steps = [{ ...redirect('https://acme.com/', 'https://www.acme.com/'), headers: { ...GOOD_HEADERS, location: 'https://www.acme.com/' } }, page('https://www.acme.com/', {})];
    expect(judgeWeb('acme.com', pages['http://acme.com/'], steps)).toEqual([]);
  });

  it('notices missing encryption and certificates that are broken or about to end', () => {
    const now = Date.now();
    const cert = (error: string | null, days: number) => [{ ...page('https://acme.com/'), certificate: { error, expires: new Date(now + days * 86_400_000) } }];
    const titles = (plain: any, secure: any) => judgeWeb('acme.com', plain, secure, now).map((f) => f.title);
    expect(titles([page('http://acme.com/')], null)[0]).toBe('No HTTPS');
    expect(titles([page('http://acme.com/')], [page('https://acme.com/')])).toEqual(['HTTP does not lead to HTTPS']);
    expect(titles(null, cert('CERT_HAS_EXPIRED', -3))).toEqual(['Certificate has expired']);
    expect(titles(null, cert('DEPTH_ZERO_SELF_SIGNED_CERT', 90))).toEqual(['Certificate is not trusted']);
    expect(titles(null, cert(null, 5))).toEqual(['Certificate expires in 5 days']);
  });

  it('lists scripts of others, not its own, pinned or commented out ones', () => {
    const html = `<script src="/a.js"></script><script src="https://static.acme.com/b.js"></script>
      <!--[if lt IE 9]><script src="https://old.example.org/x.js"></script><![endif]-->
      <script src="https://cdn.example.net/c.js" integrity="sha384-x"></script><script async src=//cdn.example.org/d.js></script>`;
    expect(unpinnedScriptHosts(html, new URL('https://acme.com/'))).toEqual(['cdn.example.org']);
  });
});

describe('DNS checks', () => {
  const dnsKeys = async () => (await scan(), keys().map((k) => k.split(':').slice(2).join(':')));

  it.each([
    [['v=spf1 +all'], 'SPF allows everyone'],
    [['v=spf1 include:mail.test'], 'SPF has no effect on forged mail'],
    [['v=spf1 -all', 'v=spf1 ~all'], 'More than one SPF record'],
    [[], 'No SPF record'],
    [['v=spf1 include:deep.test -all'], 'SPF needs too many lookups'],
    [['v=spf1 redirect=_spf.test'], null],
  ])('SPF %j', async (txt, title) => {
    records['acme.com TXT'] = txt;
    records['deep.test TXT'] = [`v=spf1 ${Array.from({ length: 10 }, (_, i) => `a:h${i}.test`).join(' ')} -all`];
    await scan();
    expect(tables.exposure_findings?.[0]?.title ?? null).toBe(title);
  });

  it('reads the policy a subdomain inherits', async () => {
    goodSite('mail.acme.com');
    records['mail.acme.com MX'] = ['10 mx.acme.com'];
    records['mail.acme.com TXT'] = ['v=spf1 -all'];
    await scan('mail.acme.com');
    expect(keys()).toEqual([]);
    records['_dmarc.acme.com TXT'] = ['v=DMARC1; p=reject; sp=none'];
    await scan('mail.acme.com');
    expect(keys()).toEqual(['dns:mail.acme.com:dmarc']);
  });

  it('does not blame a site on shared hosting for the host\'s own domain', async () => {
    goodSite('acme.vercel.app');
    await scan('acme.vercel.app');
    expect(keys()).toEqual([]);
  });

  it('tells a name that can be taken over from one that is only dead', async () => {
    records['acme.com A'] = ['93.184.216.34'];
    aliases['docs.acme.com'] = ['acme.github.io'];
    records['docs.acme.com A'] = ['185.199.108.153'];
    pages['http://docs.acme.com/'] = [page('http://docs.acme.com/', {}, "<p>There isn't a GitHub Pages site here.</p>", 404)];
    aliases['old.acme.com'] = ['gone.example.net'];
    aliases['app.acme.com'] = ['acme.azurewebsites.net'];
    await scan();
    expect(keys().filter((k) => k.startsWith('takeover'))).toEqual([
      'takeover:app.acme.com:claimable', 'takeover:docs.acme.com:claimable', 'takeover:old.acme.com:dangling',
    ]);
  });

  it('a failed lookup is not a clean result', async () => {
    records['acme.com TXT'] = [];
    expect(await dnsKeys()).toEqual(['spf']);
    const answer = mockQueryDns.getMockImplementation()!;
    mockQueryDns.mockImplementation(async (name, type) => {
      if (type === 'TXT') throw new Error('resolver down');
      return answer(name, type);
    });
    expect(await dnsKeys()).toEqual(['spf']);
  });
});

describe('storage buckets', () => {
  it('finds the ones a page uses', () => {
    const html = `<img src="https://acme-files.s3.eu-west-1.amazonaws.com/a.png"><img src="https://s3.amazonaws.com/acme-old/b.png">
      <img src="https://storage.googleapis.com/acme-media/c.png"><a href="https://acme.blob.core.windows.net/public/d">`;
    expect(findBuckets(html).map((b) => b.name)).toEqual([
      'acme-files.s3.eu-west-1.amazonaws.com', 'acme-old.s3.amazonaws.com', 'storage.googleapis.com/acme-media', 'acme.blob.core.windows.net/public',
    ]);
  });

  it('reports only those that list their files', async () => {
    const bucket = { name: 'b', listUrl: 'https://s3.amazonaws.com/b' };
    pages[bucket.listUrl] = [page(bucket.listUrl, {}, '<ListBucketResult></ListBucketResult>')];
    expect(await checkBucket(bucket)).toHaveLength(1);
    pages[bucket.listUrl] = [page(bucket.listUrl, {}, '<Error><Code>AccessDenied</Code></Error>', 403)];
    expect(await checkBucket(bucket)).toEqual([]);
    delete pages[bucket.listUrl];
    expect(await checkBucket(bucket)).toBeNull();
  });
});

it('treats a database port as critical and a web port as normal', () => {
  expect(judgePorts('93.184.216.34', [80, 443, 5432, 8080]).map((f) => f.severity)).toEqual(['CRITICAL', 'LOW']);
});

it('does not lower the score for having more hosts, nor hide a bad one', () => {
  const host = (value: string) => ({ value, checks: ['web_headers'] });
  const medium = (asset_value: string) => ({ asset_value, category: 'web_headers', severity: 'MEDIUM' }) as any;
  const many = Array.from({ length: 30 }, (_, i) => `h${i}`);
  expect(computeExposureScore(many.map(medium), many.map(host)).score).toBe(90);
  const bad = computeExposureScore([{ ...medium('h0'), severity: 'CRITICAL' }, { ...medium('h0'), severity: 'CRITICAL' }], many.map(host));
  expect(bad.score).toBeLessThan(70);
});
