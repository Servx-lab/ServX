import { getDomain } from 'tldts';

import { queryDns, type DnsAnswer, type WebResponse } from './net';
import type { ExposureSeverity, Finding } from './types';

// ─── Email spoofing and DNS hygiene ──────────────────────────────────────────

const MAX_SPF_LOOKUPS = 10;

/** Counts the lookups a mail server needs for this record; above 10 it must reject the whole record (RFC 7208). */
async function countSpfLookups(record: string, seen: Set<string>): Promise<number> {
  let count = 0;
  for (const term of record.toLowerCase().split(/\s+/).slice(1)) {
    const nested = /^[+?~-]?include:(.+)$|^redirect=(.+)$/.exec(term);
    if (nested) {
      count += 1;
      const next = nested[1] ?? nested[2];
      // Names with macros depend on the sender and cannot be followed
      if (!next.includes('%') && !seen.has(next) && count <= MAX_SPF_LOOKUPS) {
        seen.add(next);
        const { records } = await queryDns(next, 'TXT');
        const inner = records.find((r) => /^v=spf1(\s|$)/i.test(r));
        if (inner) count += await countSpfLookups(inner, seen);
      }
    } else if (/^[+?~-]?(a|mx|ptr|exists)([:/]|$)/.test(term)) {
      count += 1;
    }
  }
  return count;
}

const tag = (record: string, name: string) =>
  new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*([a-z]+)`, 'i').exec(record)?.[1].toLowerCase();

/** SPF, DMARC, DNSSEC and CAA of a domain. Throws when DNS cannot be asked. */
export async function checkDomainDns(domain: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const add = (key: string, severity: ExposureSeverity, title: string, description: string, remediation: string) =>
    findings.push({ asset_value: domain, category: 'dns', severity, title, description, remediation, dedupe_key: `dns:${domain}:${key}` });

  // e.g. vercel.app for servx.vercel.app: whoever runs that name decides about mail and DNSSEC, not this user
  const registered = getDomain(domain) ?? domain;
  const ownsZone = getDomain(domain, { allowPrivateDomains: true }) === registered;

  const [txt, mx, ownDmarc, parentDmarc, ds, caa] = await Promise.all([
    queryDns(domain, 'TXT'),
    queryDns(domain, 'MX'),
    queryDns(`_dmarc.${domain}`, 'TXT'),
    registered === domain ? null : queryDns(`_dmarc.${registered}`, 'TXT'),
    queryDns(registered, 'DS'),
    queryDns(registered, 'CAA'),
  ]);

  const receivesMail = mx.records.some((r) => !/^\d+\s*$/.test(r.replace(/\.$/, '').trim()));
  if (domain === registered || receivesMail) {
    const spf = txt.records.filter((r) => /^v=spf1(\s|$)/i.test(r));
    if (!spf.length) {
      add('spf', 'MEDIUM', 'No SPF record', `Nothing says which servers may send email as @${domain}, so forged mail is easier to deliver.`,
        receivesMail ? 'Add a TXT record that lists your mail provider and ends in "-all" or "~all".' : 'This domain receives no mail: add the TXT record "v=spf1 -all" to say it sends none.');
    } else if (spf.length > 1) {
      add('spf', 'MEDIUM', 'More than one SPF record', `${domain} has ${spf.length} SPF records, and mail servers then ignore all of them.`, 'Merge them into one TXT record.');
    } else {
      const terms = spf[0].toLowerCase().split(/\s+/);
      const all = terms.find((t) => /^[+?~-]?all$/.test(t));
      if (all === 'all' || all === '+all') {
        add('spf', 'HIGH', 'SPF allows everyone', `The record of ${domain} ends in "${all}": every server in the world may send email as @${domain}.`, 'End the record with "-all" or "~all".');
      } else if (all === '?all' || (!all && !terms.some((t) => t.startsWith('redirect=')))) {
        add('spf', 'LOW', 'SPF has no effect on forged mail', `The record of ${domain} does not say what to do with other servers.`, 'End the record with "-all" or "~all".');
      } else if ((await countSpfLookups(spf[0], new Set([domain]))) > MAX_SPF_LOOKUPS) {
        add('spf', 'MEDIUM', 'SPF needs too many lookups', `Mail servers stop after ${MAX_SPF_LOOKUPS} DNS lookups and treat the record of ${domain} as broken, so real mail can be refused.`, 'Remove providers you no longer use from the record.');
      }
    }

    const isDmarc = (r: string) => /^v=dmarc1\s*(;|$)/i.test(r);
    const own = ownDmarc.records.filter(isDmarc);
    const inherited = parentDmarc?.records.filter(isDmarc) ?? [];
    const dmarc = own.length ? own : inherited;
    // A parent can set a separate policy for its subdomains
    const policy = dmarc[0] && ((!own.length && tag(dmarc[0], 'sp')) || tag(dmarc[0], 'p'));
    if (!dmarc.length) {
      add('dmarc', 'MEDIUM', 'No DMARC policy', `Mail servers are not told to refuse email that only pretends to come from @${domain}.`,
        `Add a TXT record at _dmarc.${domain}, first with "v=DMARC1; p=none; rua=mailto:you@${domain}", then with p=quarantine or p=reject once the reports look right.`);
    } else if (dmarc.length > 1) {
      add('dmarc', 'MEDIUM', 'More than one DMARC policy', `Mail servers ignore all of them.`, `Keep one TXT record at _dmarc.${own.length ? domain : registered}.`);
    } else if (policy !== 'quarantine' && policy !== 'reject') {
      add('dmarc', 'LOW', 'DMARC only watches', `The policy of ${domain} is "${policy ?? 'not set'}", so forged mail is still delivered.`, 'Move to p=quarantine, then p=reject, once the reports show that your own mail passes.');
    }
  }

  if (ownsZone && domain === registered) {
    if (!ds.records.length) {
      add('dnssec', 'INFO', 'DNSSEC is off', `Answers about ${domain} are not signed, so a forged one cannot be told apart.`, 'Turn on DNSSEC where the domain is registered. Most registrars offer it as one switch.');
    }
    if (!caa.records.length) {
      add('caa', 'INFO', 'No CAA record', `Any certificate authority may issue a certificate for ${domain}.`, 'Add a CAA record that names the authority you use, e.g. 0 issue "letsencrypt.org".');
    }
  }
  return findings;
}

// ─── Forgotten names ─────────────────────────────────────────────────────────

// Services where a stranger can register the name an old alias still points to, from the open-source list
// https://github.com/EdOverflow/can-i-take-over-xyz. `text`: what the service shows for an unclaimed name; without it, the name itself is gone.
const CLAIMABLE: { service: string; alias: RegExp; text?: RegExp }[] = [
  { service: 'GitHub Pages', alias: /\.github\.io$/, text: /There isn't a GitHub Pages site here/ },
  { service: 'Amazon S3', alias: /\.s3[.-][a-z0-9.-]*amazonaws\.com$/, text: /<Code>NoSuchBucket<\/Code>|The specified bucket does not exist/ },
  { service: 'Bitbucket', alias: /\.bitbucket\.io$/, text: /Repository not found/ },
  { service: 'Pantheon', alias: /\.pantheonsite\.io$/, text: /404 error unknown site/ },
  { service: 'Surge', alias: /\.surge\.sh$/, text: /project not found/i },
  { service: 'Ghost', alias: /\.ghost\.io$/, text: /Site unavailable|Failed to resolve DNS path for this host/ },
  { service: 'Heroku', alias: /\.(herokuapp|herokudns)\.com$/, text: /No such app/ },
  { service: 'Azure', alias: /\.(azurewebsites\.net|cloudapp\.net|cloudapp\.azure\.com|trafficmanager\.net|blob\.core\.windows\.net|azureedge\.net)$/ },
  { service: 'AWS Elastic Beanstalk', alias: /\.elasticbeanstalk\.com$/ },
];

/** Whether a name still points to a service where its place is free. */
export function checkTakeover(host: string, answer: DnsAnswer, page: WebResponse | null): Finding[] {
  const target = answer.aliases[answer.aliases.length - 1];
  if (!target) return [];
  const claimed = CLAIMABLE.find((c) => answer.aliases.some((a) => c.alias.test(a)) && (c.text ? page && c.text.test(page.body) : answer.missing));
  if (!claimed && !answer.missing) return [];
  return [{
    asset_value: host,
    category: 'dns',
    severity: claimed ? 'HIGH' : 'LOW',
    title: claimed ? `Abandoned name can be taken over (${claimed.service})` : 'Name points to something that is gone',
    description: claimed
      ? `${host} still points to ${target}, which nobody holds any more. A stranger can register it at ${claimed.service} and show their own page under your name.`
      : `${host} points to ${target}, which does not exist.`,
    remediation: `Delete the CNAME record of ${host}, or set the service up again.`,
    dedupe_key: `takeover:${host}:${claimed ? 'claimable' : 'dangling'}`,
  }];
}
