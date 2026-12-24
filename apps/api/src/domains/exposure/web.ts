import type { IncomingHttpHeaders } from 'http';
import { getDomain } from 'tldts';

import { follow, PROBE_ORIGIN, type WebResponse } from './net';
import type { ExposureSeverity, Finding } from './types';

const SIX_MONTHS_S = 15_768_000;
const DAY_MS = 86_400_000;

// What counts as weak follows the open-source MDN HTTP Observatory: https://developer.mozilla.org/en-US/observatory/docs/tests_and_scoring

// ─── Content-Security-Policy ─────────────────────────────────────────────────

const ANY_HOST = new Set(['*', 'http:', 'https:', 'ftp:', 'http://*', 'https://*', 'http://*.*', 'https://*.*']);
type Policy = Map<string, string[]>;

/** A header can hold several policies, separated by commas, and there can be several headers. */
export function parsePolicies(values: string[]): Policy[] {
  return values
    .flatMap((v) => v.split(','))
    .map((text) => {
      const policy: Policy = new Map();
      for (const part of text.split(';')) {
        const [name, ...sources] = part.trim().toLowerCase().split(/\s+/);
        // The first one wins when a directive is repeated
        if (name && !policy.has(name)) policy.set(name, sources);
      }
      return policy;
    })
    .filter((p) => p.size > 0);
}

/** Why this policy would not stop an injected script, or null when it would. */
function scriptWeakness(policy: Policy): string | null {
  const fallback = policy.get('default-src');
  const declared = policy.get('script-src') ?? fallback;
  if (!declared) return 'it does not limit where scripts load from';

  const trusted = declared.some((s) => /^'(nonce-|sha(256|384|512)-)/.test(s));
  let script = declared;
  // Browsers ignore these next to a nonce or a hash; sites keep them for old browsers
  if (trusted) script = script.filter((s) => s !== "'unsafe-inline'");
  if (trusted && script.includes("'strict-dynamic'")) script = script.filter((s) => !ANY_HOST.has(s));

  if (script.includes("'unsafe-inline'")) return "it allows 'unsafe-inline' scripts";
  const broad = script.find((s) => ANY_HOST.has(s) || s === 'data:');
  if (broad) return `it allows scripts from "${broad}"`;
  const objects = policy.get('object-src') ?? fallback;
  if (!objects) return 'it does not limit plugins (object-src)';
  const broadObject = objects.find((s) => ANY_HOST.has(s));
  return broadObject ? `it allows plugins from "${broadObject}"` : null;
}

// ─── Cookies ─────────────────────────────────────────────────────────────────

interface Cookie { name: string; secure: boolean; httpOnly: boolean }

function parseCookies(headers: IncomingHttpHeaders): Cookie[] {
  return (headers['set-cookie'] ?? []).map((line) => {
    const [pair, ...attributes] = line.split(';');
    const flags = new Set(attributes.map((a) => a.trim().toLowerCase()));
    return { name: pair.split('=')[0].trim(), secure: flags.has('secure'), httpOnly: flags.has('httponly') };
  });
}

/** Cookies that sign someone in. CSRF tokens must be readable by scripts, and load balancer cookies hold no session. */
const isSessionCookie = (name: string) =>
  /sess|login|auth|jwt/i.test(name) && !/csrf|xsrf|affinity/i.test(name);

// ─── Checks on one host ──────────────────────────────────────────────────────

/** Browsers do not run what is inside a comment. */
const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim();

function metaPolicies(html: string): string[] {
  return [...withoutComments(html).matchAll(/<meta\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((tag) => /http-equiv\s*=\s*["']?content-security-policy["'\s]/i.test(tag))
    .map((tag) => /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag))
    .map((m) => m?.[1] ?? m?.[2] ?? '');
}

/** Scripts from someone else's domain that the browser runs without comparing them to a known version. */
export function unpinnedScriptHosts(html: string, page: URL): string[] {
  const own = getDomain(page.hostname, { allowPrivateDomains: true });
  const hosts = new Set<string>();
  for (const [tag] of withoutComments(html).matchAll(/<script\b[^>]*>/gi)) {
    const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!src || /\bintegrity\s*=/i.test(tag)) continue;
    try {
      const { hostname, protocol } = new URL(src[1] ?? src[2] ?? src[3], page);
      if (/^https?:$/.test(protocol) && getDomain(hostname, { allowPrivateDomains: true }) !== own) hosts.add(hostname);
    } catch {
      // Not an address
    }
  }
  return [...hosts];
}

export interface WebInspection {
  findings: Finding[];
  /** The page itself, for the checks that read it. */
  page: WebResponse;
}

/** Judges what a host answered over http and https. Either can be null: nothing answered there. */
export function judgeWeb(host: string, plain: WebResponse[] | null, secure: WebResponse[] | null, now = Date.now()): Finding[] {
  const findings: Finding[] = [];
  const add = (key: string, severity: ExposureSeverity, title: string, description: string, remediation: string) =>
    findings.push({ asset_value: host, category: 'web_headers', severity, title, description, remediation, dedupe_key: `header:${host}:${key}` });

  const entry = secure?.[0];
  const certificate = entry?.certificate;
  if (!secure) {
    add('https', 'HIGH', 'No HTTPS', `${host} answers over plain HTTP only, so anyone on the way can read and change what visitors send and receive.`,
      'Install a certificate (Let\'s Encrypt is free, and most hosting providers do it for you) and serve the site over HTTPS.');
  } else if (certificate?.error) {
    const expired = certificate.error === 'CERT_HAS_EXPIRED';
    add('certificate', 'HIGH', expired ? 'Certificate has expired' : 'Certificate is not trusted',
      `Browsers show a full-page warning instead of ${host} (${certificate.error}).`,
      expired ? 'Renew the certificate and turn on automatic renewal.' : 'Install a certificate from a public authority that covers this exact name, with its full chain.');
  } else if (certificate?.expires) {
    const days = Math.floor((certificate.expires.getTime() - now) / DAY_MS);
    if (days < 14) {
      add('certificate', 'MEDIUM', `Certificate expires in ${days} days`, `Automatic renewal normally happens earlier than this, so it has probably stopped working on ${host}.`,
        'Renew the certificate now and check why automatic renewal did not run.');
    }
  }

  if (secure && plain && plain[plain.length - 1].url.protocol !== 'https:') {
    add('http-redirect', 'HIGH', 'HTTP does not lead to HTTPS', `http://${host} shows the page without encryption instead of sending visitors to https://${host}.`,
      'Redirect every http:// address to https:// with a 301.');
  }

  // Read from the first answer: it protects this name, wherever it leads next
  let hsts = false;
  if (entry && !certificate?.error) {
    const value = first(entry.headers['strict-transport-security']);
    const maxAge = Number(/max-age\s*=\s*"?(\d+)/i.exec(value ?? '')?.[1] ?? NaN);
    hsts = maxAge >= SIX_MONTHS_S;
    if (!value) {
      add('strict-transport-security', 'HIGH', 'Missing Strict-Transport-Security (HSTS) header', `${host} does not tell browsers to always use HTTPS, so a first visit can be intercepted.`,
        'Send "Strict-Transport-Security: max-age=31536000; includeSubDomains".');
    } else if (!hsts) {
      add('strict-transport-security', 'MEDIUM', 'Strict-Transport-Security (HSTS) is too weak',
        Number.isNaN(maxAge) ? `The header on ${host} has no valid max-age, so browsers ignore it.` : `Browsers forget it after ${maxAge < 86400 ? 'less than a day' : `${Math.round(maxAge / 86400)} days`}; six months is the accepted minimum.`,
        'Send "Strict-Transport-Security: max-age=31536000; includeSubDomains".');
    }
  }

  const steps = secure ?? plain;
  if (!steps) return findings;
  const page = steps[steps.length - 1];

  const cookies = steps.filter((s) => s.url.hostname === host).flatMap((s) => parseCookies(s.headers));
  const names = (list: Cookie[]) => [...new Set(list.map((c) => c.name))].slice(0, 5).join(', ');
  const session = cookies.filter((c) => isSessionCookie(c.name));
  const openSession = session.filter((c) => !c.secure);
  const readable = session.filter((c) => !c.httpOnly);
  const open = cookies.filter((c) => !c.secure && !isSessionCookie(c.name));
  if (openSession.length) {
    add('cookie-session-secure', hsts ? 'LOW' : 'HIGH', 'Session cookie without Secure', `${names(openSession)} can be sent over plain HTTP, where it can be stolen to sign in as the visitor.`, 'Add the Secure attribute to these cookies.');
  }
  if (readable.length) {
    add('cookie-session-httponly', 'MEDIUM', 'Session cookie readable by scripts', `${names(readable)} has no HttpOnly attribute, so an injected script could steal the session.`, 'Add the HttpOnly attribute to these cookies.');
  }
  if (open.length && !hsts) {
    add('cookie-secure', 'LOW', 'Cookies without Secure', `${names(open)} can be sent over plain HTTP.`, 'Add the Secure attribute to these cookies.');
  }

  // The page belongs to another host, which is judged under its own name
  if (page.url.hostname !== host) return findings;

  const headerPolicies = parsePolicies([page.headers['content-security-policy'] ?? []].flat());
  const policies = [...headerPolicies, ...parsePolicies(metaPolicies(page.body))];
  if (!policies.length) {
    add('content-security-policy', 'MEDIUM', 'Missing Content-Security-Policy (CSP) header', `If someone manages to inject a script into ${host}, nothing in the browser stops it from running.`,
      'Add a policy that names the places scripts may load from. Start with Content-Security-Policy-Report-Only to see what it would block.');
  } else {
    // Every policy applies, so one strong policy is enough
    const weaknesses = policies.map(scriptWeakness);
    if (weaknesses.every(Boolean)) {
      add('content-security-policy', 'MEDIUM', 'Content-Security-Policy does not stop injected scripts', `${host} has a policy, but ${weaknesses[0]}.`,
        "Remove 'unsafe-inline' and wildcards from script-src, use nonces or hashes, and set object-src 'none'.");
    }
  }

  // A header sent twice arrives as "a, a"
  const framing = [...new Set((first(page.headers['x-frame-options']) ?? '').toLowerCase().split(',').map((v) => v.trim()))].join(', ');
  const framingPolicy = headerPolicies.some((p) => p.has('frame-ancestors'));
  if (!framingPolicy && framing !== 'deny' && framing !== 'sameorigin') {
    add('x-frame-options', 'MEDIUM', framing ? 'X-Frame-Options has no effect' : 'Missing X-Frame-Options header',
      framing ? `Browsers ignore the value "${framing.slice(0, 60)}" on ${host}.` : `Another site can show ${host} inside its own page and trick visitors into clicking on it.`,
      'Send "Content-Security-Policy: frame-ancestors \'self\'" or "X-Frame-Options: DENY".');
  }

  if (first(page.headers['x-content-type-options'])?.toLowerCase().split(',')[0].trim() !== 'nosniff') {
    add('x-content-type-options', 'LOW', 'Missing X-Content-Type-Options header', `Browsers may guess that a file on ${host} is a script and run it.`, 'Send "X-Content-Type-Options: nosniff".');
  }

  // A missing header is fine, because browsers default to a safe policy; an unsafe one overrides that
  const referrer = first(page.headers['referrer-policy'])?.toLowerCase().split(',').pop()?.trim();
  if (referrer === 'unsafe-url' || referrer === 'no-referrer-when-downgrade') {
    add('referrer-policy', 'LOW', 'Referrer-Policy leaks full addresses', `"${referrer}" sends the full address of each page, with anything private in it, to every site it links to.`, 'Send "Referrer-Policy: strict-origin-when-cross-origin".');
  }

  if (page.headers['access-control-allow-origin'] === PROBE_ORIGIN && page.headers['access-control-allow-credentials'] === 'true') {
    add('cors', 'HIGH', 'Any website can read signed-in data', `${host} repeats whatever origin asks and allows cookies, so any page a visitor opens can read their data here.`,
      'Compare the Origin header with a fixed list and only answer the ones on it.');
  }

  const unpinned = unpinnedScriptHosts(page.body, page.url);
  if (unpinned.length) {
    // Only a hint: it can just as well be a second domain of the same company
    add('subresource-integrity', 'INFO', 'Runs scripts from other domains', `The page runs scripts from ${unpinned.slice(0, 5).join(', ')} without checking that they are unchanged. If one of them is broken into, so is ${host}.`,
      'Host these scripts yourself, or add an integrity attribute where the file never changes.');
  }

  return findings;
}

/** Null when the host answers on neither port. */
export async function inspectWeb(host: string): Promise<WebInspection | null> {
  const [secure, plain] = await Promise.all([
    follow(`https://${host}/`).catch(() => null),
    follow(`http://${host}/`).catch(() => null),
  ]);
  const steps = secure ?? plain;
  if (!steps) return null;
  return { findings: judgeWeb(host, plain, secure), page: steps[steps.length - 1] };
}

// ─── Storage buckets ─────────────────────────────────────────────────────────

export interface Bucket { name: string; listUrl: string }

/** Buckets named in a page or a DNS alias. Guessing names would report other people's. */
export function findBuckets(text: string): Bucket[] {
  const found = new Map<string, string>();
  const s3 = 's3[.-](?:dualstack\\.)?(?:[a-z0-9-]+\\.)?amazonaws\\.com';
  const list = '?list-type=2&max-keys=1';
  for (const m of text.matchAll(new RegExp(`\\b([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])\\.(${s3})`, 'gi'))) {
    found.set(`${m[1]}.${m[2]}`, `https://${m[2]}/${m[1]}${list}`);
  }
  for (const m of text.matchAll(new RegExp(`//(${s3})/([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])`, 'gi'))) {
    found.set(`${m[2]}.${m[1]}`, `https://${m[1]}/${m[2]}${list}`);
  }
  for (const m of text.matchAll(/\/\/storage\.googleapis\.com\/([a-z0-9][a-z0-9._-]{1,61}[a-z0-9])/gi)) {
    found.set(`storage.googleapis.com/${m[1]}`, `https://storage.googleapis.com/${m[1]}?max-keys=1`);
  }
  for (const m of text.matchAll(/\b([a-z0-9][a-z0-9-]{1,61}[a-z0-9]\.[a-z0-9]+)\.digitaloceanspaces\.com/gi)) {
    if (!m[1].endsWith('.cdn')) found.set(`${m[1]}.digitaloceanspaces.com`, `https://${m[1]}.digitaloceanspaces.com/?max-keys=1`);
  }
  for (const m of text.matchAll(/\b([a-z0-9]{3,24}\.blob\.core\.windows\.net)\/([a-z0-9$][a-z0-9-]{2,62})/gi)) {
    found.set(`${m[1]}/${m[2]}`, `https://${m[1]}/${m[2]}?restype=container&comp=list&maxresults=1`);
  }
  return [...found].map(([name, listUrl]) => ({ name: name.toLowerCase(), listUrl }));
}

/** Whether a stranger can list the files. Null when the storage did not answer. */
export async function checkBucket(bucket: Bucket): Promise<Finding[] | null> {
  let answer: WebResponse;
  try {
    [answer] = (await follow(bucket.listUrl)).slice(-1);
  } catch {
    return null;
  }
  if (answer.status !== 200 || !/<(ListBucketResult|EnumerationResults)\b/.test(answer.body)) return [];
  return [{
    asset_value: bucket.name,
    category: 'cloud_storage',
    severity: 'HIGH',
    title: 'Storage bucket lists its files to anyone',
    description: `Your pages use ${bucket.name}, and anyone can read the full list of files in it, including the ones nothing links to.`,
    remediation: 'Remove the public "list" permission from the bucket. Single files can stay public without it.',
    dedupe_key: `bucket:${bucket.name}:listing`,
  }];
}

