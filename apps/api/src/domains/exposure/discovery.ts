import { randomBytes } from 'crypto';

import { queryDns, USER_AGENT, type DnsAnswer } from './net';

// Tried in addition to the certificate logs, for names that never had a certificate of their own
const COMMON_SUBDOMAINS = [
  'www', 'api', 'app', 'staging', 'dev', 'test', 'admin', 'mail', 'vpn', 'db', 'database', 'gateway', 'auth',
  'dashboard', 'internal', 'beta', 'demo', 'docs', 'blog', 'status', 'cdn', 'static', 'assets', 'shop', 'portal',
  'git', 'jenkins', 'grafana', 'ftp', 'old',
];
const MAX_CANDIDATES = 300;
const LOG_TIMEOUT_MS = 15_000;

/** Runs `mapper` over `items`, at most `limit` at a time. */
export async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  const worker = async () => {
    while (index < items.length) {
      const current = index++;
      results[current] = await mapper(items[current]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function getJson(url: string): Promise<any[]> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(LOG_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return (await res.json()) as any[];
}

/**
 * Names from the public certificate logs: every certificate ever issued for the domain is listed there.
 * Two services, because either one is often down; no answer from both only means fewer names.
 */
async function namesFromCertificates(domain: string): Promise<string[]> {
  const encoded = encodeURIComponent(domain);
  const answers = await Promise.allSettled([
    getJson(`https://api.certspotter.com/v1/issuances?domain=${encoded}&include_subdomains=true&expand=dns_names`)
      .then((rows) => rows.flatMap((r) => r.dns_names ?? [])),
    getJson(`https://crt.sh/?q=${encoded}&output=json&exclude=expired`)
      .then((rows) => rows.flatMap((r) => String(r.name_value ?? '').split('\n'))),
  ]);
  answers.forEach((a) => a.status === 'rejected' && console.warn('[Exposure] Certificate log skipped:', a.reason?.message));
  return answers.flatMap((a) => (a.status === 'fulfilled' ? a.value : []));
}

export interface Host {
  name: string;
  answer: DnsAnswer;
}

export interface Discovery {
  hosts: Host[];
  /** Names seen before that no longer exist. */
  gone: string[];
}

/** An address, IPv4 first; IPv6 only when there is no other. */
async function resolveHost(name: string): Promise<DnsAnswer> {
  const v4 = await queryDns(name, 'A');
  return v4.records.length || v4.missing ? v4 : queryDns(name, 'AAAA');
}

/** Finds the hosts of a domain. `known` are the ones earlier scans found: they are asked about again even if the logs are down. */
export async function discoverHosts(domain: string, known: string[]): Promise<Discovery> {
  const [root, wildcard, logged] = await Promise.all([
    resolveHost(domain),
    // A name nobody would create: if it has an address, every name does
    resolveHost(`servx-${randomBytes(6).toString('hex')}.${domain}`),
    namesFromCertificates(domain),
  ]);

  const inDomain = (name: string) => name.endsWith(`.${domain}`) && /^[a-z0-9_.-]+$/.test(name);
  const guesses = COMMON_SUBDOMAINS.map((s) => `${s}.${domain}`);
  const evidence = new Set([...known, ...logged.map((n) => n.toLowerCase().replace(/^\*\./, ''))].filter(inDomain));
  const candidates = [...new Set([`www.${domain}`, ...known.filter(inDomain), ...guesses, ...evidence])].slice(0, MAX_CANDIDATES);

  const answers = await mapWithConcurrency(candidates, 15, (name) => resolveHost(name).catch(() => null));
  const catchAll = wildcard.records.length > 0 || wildcard.aliases.length > 0;
  const hosts: Host[] = [{ name: domain, answer: root }];
  const gone: string[] = [];
  candidates.forEach((name, i) => {
    const answer = answers[i];
    if (!answer) return;
    const exists = answer.records.length > 0 || answer.aliases.length > 0;
    if (!exists) {
      if (known.includes(name)) gone.push(name);
      return;
    }
    // With a catch-all record every guess "exists", and big hosts answer each time with other addresses, so comparing
    // them proves nothing. Only believe names that a certificate or an earlier scan names.
    if (catchAll && !evidence.has(name)) return;
    hosts.push({ name, answer });
  });
  return { hosts, gone };
}
