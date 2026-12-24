import axios from 'axios';
import { getDomain, parse } from 'tldts';
import { domainToASCII } from 'url';

import { decrypt } from '@servx/crypto';
import { AppError, ConflictError, ValidationError } from '@servx/errors';
import { HOSTING_DB_NAME_TO_KEY } from '@servx/config';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { auditEmitter } from '../operations/auditEmitter';

import { discoverHosts, mapWithConcurrency, type Host } from './discovery';
import { checkDomainDns, checkTakeover } from './dns';
import { isPublicAddress } from './net';
import { checkOwnServer, lookUpPorts } from './ports';
import { computeExposureScore, type CheckedAsset, type ExposureScore } from './scoring';
import type { CheckName, CheckResult, DiscoveredAsset, ExposureCategory, Finding } from './types';
import { checkBucket, findBuckets, inspectWeb, type Bucket } from './web';

const HTTP_TIMEOUT = 8000;
const SCAN_CONCURRENCY = 10;
// Keeps one scan to a couple of minutes and a few hundred requests
const MAX_HOSTS = 60;
const MAX_BUCKETS = 20;
const SCANS_PER_HOUR = 20;

const CHECK_CATEGORY: Record<CheckName, ExposureCategory> = {
  header: 'web_headers',
  dns: 'dns',
  takeover: 'dns',
  bucket: 'cloud_storage',
  port: 'network',
};

// ─── Asset discovery ───────────────────────────────────────────────────────────

/** The domain in the form DNS knows it, or an error the user can act on. */
export function normalizeDomain(input: unknown): string {
  const domain = domainToASCII(String(input ?? '').trim().toLowerCase().replace(/\.$/, ''));
  const parsed = parse(domain, { allowPrivateDomains: true });
  // The last part keeps out addresses, single words, and shared endings such as co.uk or github.io
  if (!domain || parsed.hostname !== domain || parsed.isIp || !parsed.domain || !(parsed.isIcann || parsed.isPrivate)) {
    throw new ValidationError('Enter a domain you own, such as "company.com".');
  }
  return domain;
}

/**
 * Discovers cloud-hosted assets by reusing the user's encrypted hosting_vault tokens.
 * Currently supports Vercel domains and DigitalOcean droplet IPs.
 * `complete` is false when an account did not answer, so its servers must not be taken for deleted ones.
 */
export async function discoverCloudAssets(userId: string): Promise<{ assets: DiscoveredAsset[]; complete: boolean }> {
  const assets: DiscoveredAsset[] = [];
  let complete = true;

  const { data: connections, error } = await supabaseAdmin
    .from('hosting_vault')
    .select('id, provider, encrypted_config, iv')
    .eq('user_id', userId);

  if (error) return { assets, complete: false };

  for (const conn of connections ?? []) {
    try {
      let rawConfig = conn.encrypted_config;
      if (conn.iv && conn.iv !== '') {
        rawConfig = decrypt({ iv: conn.iv, content: conn.encrypted_config });
      }
      const parsed = JSON.parse(rawConfig) as { token?: string; apiKey?: string };
      const token = parsed.token ?? parsed.apiKey;
      if (!token) continue;

      const providerKey = HOSTING_DB_NAME_TO_KEY[String(conn.provider)];

      if (providerKey === 'vercel') {
        const res = await axios.get('https://api.vercel.com/v5/domains?limit=50', {
          headers: { Authorization: `Bearer ${token}` },
          timeout: HTTP_TIMEOUT,
        });
        for (const d of res.data?.domains ?? []) {
          if (d?.name) assets.push({ asset_type: 'DOMAIN', value: d.name, source: 'vercel', parent_domain: d.name });
        }
      } else if (providerKey === 'digitalocean') {
        const res = await axios.get('https://api.digitalocean.com/v2/droplets?per_page=100', {
          headers: { Authorization: `Bearer ${token}` },
          timeout: HTTP_TIMEOUT,
        });
        for (const droplet of res.data?.droplets ?? []) {
          const v4 = droplet?.networks?.v4 ?? [];
          for (const net of v4) {
            if (net?.type === 'public' && net?.ip_address) {
              assets.push({
                asset_type: 'IP',
                value: net.ip_address,
                source: 'digitalocean',
                metadata: { droplet: droplet.name },
              });
            }
          }
        }
      }
    } catch (err: any) {
      complete = false;
      console.warn(`[Exposure] Cloud discovery failed for connection ${conn.id}:`, err.message);
    }
  }

  return { assets, complete };
}

// ─── Persistence ─────────────────────────────────────────────────────────────

/** Long lists go in parts: they travel in the address of the request, which has a maximum length. */
async function inParts<T>(items: T[], run: (part: T[]) => PromiseLike<{ error: unknown }>): Promise<void> {
  for (let i = 0; i < items.length; i += 100) {
    const { error } = await run(items.slice(i, i + 100));
    if (error) throw error;
  }
}

async function persistAssets(userId: string, assets: DiscoveredAsset[]): Promise<void> {
  const now = new Date().toISOString();
  const rows = assets.map((a) => ({
    user_id: userId,
    asset_type: a.asset_type,
    value: a.value,
    source: a.source,
    parent_domain: a.parent_domain ?? null,
    metadata: a.metadata ?? {},
    last_scanned_at: now,
  }));
  await inParts(rows, (part) => supabaseAdmin.from('exposure_assets').upsert(part, { onConflict: 'user_id,asset_type,value' }));
}

async function persistFindings(userId: string, findings: Finding[]): Promise<void> {
  const rows = findings.map((f) => ({
    user_id: userId,
    asset_value: f.asset_value,
    category: f.category,
    severity: f.severity,
    title: f.title,
    description: f.description ?? null,
    remediation: f.remediation ?? null,
    dedupe_key: f.dedupe_key,
    metadata: f.metadata ?? {},
    resolved: false,
  }));
  await inParts(rows, (part) => supabaseAdmin.from('exposure_findings').upsert(part, { onConflict: 'user_id,dedupe_key' }));
}

/**
 * Marks findings as resolved when their target was checked again and the problem is gone, or the target itself is.
 * A check that could not run leaves its findings open: "could not check" is not "fixed".
 */
async function resolveFixedFindings(userId: string, results: CheckResult[], gone: string[]): Promise<void> {
  const checked = new Set(results.filter((r) => r.findings).map((r) => `${r.check}:${r.target}`));
  const stillThere = new Set(results.flatMap((r) => r.findings ?? []).map((f) => f.dedupe_key));
  const goneNames = new Set(gone);
  const targets = [...new Set([...results.map((r) => r.target), ...gone])];
  const fixed: string[] = [];

  await inParts(targets, async (part) => {
    const { data, error } = await supabaseAdmin
      .from('exposure_findings')
      .select('id, dedupe_key, asset_value')
      .eq('user_id', userId)
      .eq('resolved', false)
      .in('asset_value', part);
    for (const f of data ?? []) {
      const wasChecked = checked.has(`${String(f.dedupe_key).split(':')[0]}:${f.asset_value}`);
      if (goneNames.has(f.asset_value) || (wasChecked && !stillThere.has(f.dedupe_key))) fixed.push(f.id);
    }
    return { error };
  });
  await inParts(fixed, (part) =>
    supabaseAdmin.from('exposure_findings').update({ resolved: true }).eq('user_id', userId).in('id', part));
}

// ─── Orchestration ─────────────────────────────────────────────────────────────

export interface ScanResult {
  domain: string;
  /** Hosts that were looked at, and how many of them answered. */
  hosts: number;
  reachable: number;
  /** Hosts found but left out, because one scan looks at 60 at most. */
  skipped: number;
  findings: number;
  score: ExposureScore;
}

// shortcut: kept in memory, which is right for one API server; with several, move both to Redis.
const running = new Map<string, string>();
const recent = new Map<string, number[]>();

/** One scan at a time, and a limit per hour: every scan sends requests to servers on the internet. */
function claimScan(userId: string, domain: string): void {
  const active = running.get(userId);
  if (active) throw new ConflictError(`A scan of ${active} is still running. Wait until it has finished.`);
  const hourAgo = Date.now() - 3_600_000;
  const starts = (recent.get(userId) ?? []).filter((t) => t > hourAgo);
  if (starts.length >= SCANS_PER_HOUR) {
    throw new AppError(`You can run ${SCANS_PER_HOUR} scans an hour. Try again later.`, 429, 'SCAN_LIMIT');
  }
  recent.set(userId, [...starts, Date.now()]);
  running.set(userId, domain);
}

/** Everything about one host: its web page, whether its name can be taken over, and the buckets it uses. */
async function scanHost({ name, answer }: Host) {
  const web = await inspectWeb(name);
  const results: CheckResult[] = [
    { check: 'header', target: name, findings: web?.findings ?? null },
    { check: 'takeover', target: name, findings: checkTakeover(name, answer, web?.page ?? null) },
  ];
  return { results, buckets: findBuckets(`${answer.aliases.join(' ')} ${web?.page.body ?? ''}`), answered: Boolean(web) };
}

/** Finds what a domain shows to the internet, checks it, and stores what is wrong. */
export async function runScan(userId: string, userEmail: string, input: string): Promise<ScanResult> {
  const domain = normalizeDomain(input);
  claimScan(userId, domain);
  try {
    return await scan(userId, userEmail, domain);
  } finally {
    running.delete(userId);
  }
}

async function scan(userId: string, userEmail: string, domain: string): Promise<ScanResult> {
  console.log(`[Exposure] Scan started for ${userId} on ${domain}`);
  auditEmitter.log(userEmail, 'security', `🛰️ Exposure scan started for ${domain}`);

  const { data: earlier, error } = await supabaseAdmin
    .from('exposure_assets')
    .select('asset_type, value, source, parent_domain, metadata')
    .eq('user_id', userId);
  if (error) throw error;
  const earlierHere = (type: string): any[] =>
    (earlier ?? []).filter((a: any) => a.asset_type === type && a.parent_domain === domain && a.source !== 'digitalocean');

  const [found, cloud] = await Promise.all([
    discoverHosts(domain, earlierHere('SUBDOMAIN').map((a) => a.value)),
    discoverCloudAssets(userId),
  ]);
  if (found.hosts[0].answer.missing) {
    throw new ValidationError(`"${domain}" does not exist. Check the spelling and try again.`);
  }

  const hosts = found.hosts.slice(0, MAX_HOSTS);
  const cloudIps = new Set(cloud.assets.filter((a) => a.asset_type === 'IP').map((a) => a.value));
  const ips = [...new Set([...cloudIps, ...hosts.flatMap((h) => h.answer.records)])].filter(isPublicAddress);
  const shodanKey = process.env.SHODAN_API_KEY;

  const [scanned, dnsFindings, portResults] = await Promise.all([
    mapWithConcurrency(hosts, SCAN_CONCURRENCY, scanHost),
    checkDomainDns(domain).catch((err) => {
      console.warn('[Exposure] DNS check skipped:', err.message);
      return null;
    }),
    mapWithConcurrency(ips, 3, async (ip): Promise<CheckResult> => ({
      check: 'port',
      target: ip,
      findings: cloudIps.has(ip) ? await checkOwnServer(ip) : shodanKey ? await lookUpPorts(ip, shodanKey) : null,
    })),
  ]);
  // Buckets seen before are asked again even when no page names them any more: they may still be open
  const known: Bucket[] = earlierHere('BUCKET')
    .filter((a) => a.metadata?.listUrl)
    .map((a) => ({ name: a.value, listUrl: a.metadata.listUrl }));
  const buckets = [...new Map([...known, ...scanned.flatMap((s) => s.buckets)].map((b) => [b.name, b])).values()].slice(0, MAX_BUCKETS);
  const bucketResults = await mapWithConcurrency(buckets, 5, async (bucket): Promise<CheckResult> => ({
    check: 'bucket',
    target: bucket.name,
    findings: await checkBucket(bucket),
  }));
  const results: CheckResult[] = [
    ...scanned.flatMap((s) => s.results),
    { check: 'dns', target: domain, findings: dnsFindings },
    ...portResults,
    ...bucketResults,
  ];

  // Stored with the asset, so that only what was looked at counts as healthy
  const checksOf = (value: string) => [
    ...new Set(results.filter((r) => r.target === value && r.findings).map((r) => CHECK_CATEGORY[r.check])),
  ];
  const assets: DiscoveredAsset[] = [
    ...hosts.map(({ name }): DiscoveredAsset => ({
      asset_type: name === domain ? 'DOMAIN' : 'SUBDOMAIN', value: name, source: 'dns', parent_domain: domain,
    })),
    ...ips.filter((ip) => !cloudIps.has(ip)).map((ip): DiscoveredAsset => ({
      asset_type: 'IP', value: ip, source: 'dns', parent_domain: domain,
    })),
    ...buckets.map(({ name, listUrl }): DiscoveredAsset => ({
      asset_type: 'BUCKET', value: name, source: 'web', parent_domain: domain, metadata: { listUrl },
    })),
    ...cloud.assets.filter((a) => a.asset_type === 'IP'),
  ].map((a) => ({ ...a, metadata: { ...a.metadata, checks: checksOf(a.value) } }));

  // Domains in the hosting account that were never scanned: listed, so that they can be chosen
  const listed = new Set([domain, ...(earlier ?? []).map((a: any) => a.value)]);
  const offered = cloud.assets.filter((a) => a.asset_type === 'DOMAIN' && !listed.has(a.value));
  // Addresses that no name and no server of the user leads to any more
  const goneIps = [
    ...earlierHere('IP'),
    ...(cloud.complete ? (earlier ?? []).filter((a: any) => a.source === 'digitalocean') : []),
  ].map((a) => a.value).filter((ip) => !ips.includes(ip));

  const findings = results.flatMap((r) => r.findings ?? []);
  await persistAssets(userId, [...assets, ...offered]);
  await persistFindings(userId, findings);
  await resolveFixedFindings(userId, results, [...found.gone, ...goneIps]);
  await inParts([...found.gone, ...goneIps], (part) =>
    supabaseAdmin.from('exposure_assets').delete().eq('user_id', userId).in('value', part));

  const score = computeExposureScore(findings, assets.map(toChecked));
  auditEmitter.log(
    userEmail,
    'security',
    `🛰️ Exposure scan complete for ${domain}: score ${score.score} (${score.grade}), ${findings.length} findings`
  );
  console.log(`[Exposure] Scan complete for ${domain}: ${assets.length} assets, ${findings.length} findings`);

  return {
    domain,
    hosts: hosts.length,
    reachable: scanned.filter((s) => s.answered).length,
    skipped: found.hosts.length - hosts.length,
    findings: findings.length,
    score,
  };
}

// ─── Reading ─────────────────────────────────────────────────────────────────

const toChecked = (asset: { value: string; metadata?: any }): CheckedAsset => ({
  value: asset.value,
  checks: asset.metadata?.checks ?? [],
});

function countBy(findings: Finding[], key: 'severity' | 'category'): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const finding of findings) counts[finding[key]] = (counts[finding[key]] || 0) + 1;
  return counts;
}

/** Returns the aggregated exposure summary (score + counts) for the dashboard overview cards. */
export async function getExposureSummary(userId: string) {
  const [
    { data: assets, error: assetsError },
    { data: findings, error: findingsError },
    { data: resolved, count: resolvedFindings, error: resolvedError },
  ] = await Promise.all([
    supabaseAdmin.from('exposure_assets').select('asset_type, value, metadata').eq('user_id', userId),
    supabaseAdmin.from('exposure_findings').select('*').eq('user_id', userId).eq('resolved', false),
    supabaseAdmin
      .from('exposure_findings')
      .select('created_at, updated_at', { count: 'exact' })
      .eq('user_id', userId)
      .eq('resolved', true)
      .order('updated_at', { ascending: false }),
  ]);
  // Without this a database error would be reported as a perfect score of 100
  const readError = assetsError || findingsError || resolvedError;
  if (readError) throw readError;

  const findingsList: Finding[] = (findings || []).map((f: any) => ({
    asset_value: f.asset_value,
    category: f.category,
    severity: f.severity,
    title: f.title,
    dedupe_key: f.dedupe_key,
  }));

  const assetList = assets || [];
  const checkedAssets = assetList.map(toChecked);
  const score = computeExposureScore(findingsList, checkedAssets);

  const criticalFindings = (findings || []).filter(
    (f: any) => f.severity === 'CRITICAL' || f.severity === 'HIGH'
  ).length;

  return {
    score,
    assets: {
      total: assetList.length,
      domains: assetList.filter((a: any) => a.asset_type === 'DOMAIN' || a.asset_type === 'SUBDOMAIN').length,
      ips: assetList.filter((a: any) => a.asset_type === 'IP').length,
      buckets: assetList.filter((a: any) => a.asset_type === 'BUCKET').length,
    },
    criticalFindings,
    openFindings: {
      total: findingsList.length,
      bySeverity: countBy(findingsList, 'severity'),
      byCategory: countBy(findingsList, 'category'),
    },
    resolvedFindings: resolvedFindings ?? 0,
    // A category nothing looked at scores 100, so the UI must not show it as healthy
    checkedCategories: [...new Set([...checkedAssets.flatMap((a) => a.checks), ...findingsList.map((f) => f.category)])],
    /** The domain being scanned right now, so the page still says so after a reload. */
    scanning: running.get(userId) ?? null,
    // shortcut: one open/close pair per finding, so a finding that came back loses its earlier gap;
    // add a score snapshot table if exact history is needed.
    history: [
      ...(findings || []).map((f: any) => ({ openedAt: f.created_at, closedAt: null })),
      ...(resolved || []).map((f: any) => ({ openedAt: f.created_at, closedAt: f.updated_at })),
    ],
  };
}

export async function getFindings(userId: string, category?: string) {
  let query = supabaseAdmin
    .from('exposure_findings')
    .select('*')
    .eq('user_id', userId)
    .eq('resolved', false)
    .order('severity', { ascending: true })
    .order('created_at', { ascending: false })
    .limit(1000);

  if (category && category !== 'all') {
    if (category === 'open_ports') query = query.eq('category', 'network');
    else if (category === 'missing_headers') query = query.eq('category', 'web_headers');
    else if (category === 'critical') query = query.in('severity', ['CRITICAL', 'HIGH']);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[Exposure] Failed to fetch findings:', error.message);
    throw error;
  }
  return data || [];
}

export async function getAssets(userId: string) {
  const { data, error } = await supabaseAdmin
    .from('exposure_assets')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

/** Stops watching a domain: its hosts and everything found on them. */
export async function removeDomain(userId: string, input: string): Promise<void> {
  const domain = normalizeDomain(input);
  if (running.get(userId) === domain) throw new ConflictError(`Wait until the scan of ${domain} has finished.`);
  const { data, error } = await supabaseAdmin
    .from('exposure_assets')
    .select('value')
    .eq('user_id', userId)
    .eq('parent_domain', domain);
  if (error) throw error;
  // Findings first: if the second step fails, the domain is still listed and can be removed again
  await inParts([...new Set([domain, ...(data ?? []).map((a: any) => a.value)])], (part) =>
    supabaseAdmin.from('exposure_findings').delete().eq('user_id', userId).in('asset_value', part));
  const { error: removeError } = await supabaseAdmin
    .from('exposure_assets')
    .delete()
    .eq('user_id', userId)
    .eq('parent_domain', domain);
  if (removeError) throw removeError;
}
