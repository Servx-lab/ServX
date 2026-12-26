import axios from 'axios';

import { mapWithConcurrency } from '../exposure/discovery';
import type { Package } from './lockfiles';
import { firstGood, holds, type Affected } from './versions';

// https://google.github.io/osv.dev/api/ · no key, no limit on requests

const API = 'https://api.osv.dev/v1';
const PER_REQUEST = 1000;
const AT_ONCE = 12;

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';
const ORDER: Severity[] = ['unknown', 'low', 'medium', 'high', 'critical'];
export const worst = (list: Severity[]): Severity => ORDER[Math.max(0, ...list.map((s) => ORDER.indexOf(s)))];

/** What is needed of a report, which can be a hundred kilobytes long. */
interface Report {
  id: string;
  aliases: string[];
  summary: string;
  severity: Severity;
  published: string | null;
  /** By "ecosystem name". */
  affected: Record<string, Affected[]>;
}

/** One known hole in one package, however many reports there are about it. */
export interface Hole {
  /** The report ServX quotes. */
  id: string;
  /** All reports about it. */
  ids: string[];
  summary: string;
  severity: Severity;
  /** Not a mistake in the package: the package itself is an attack. */
  malware: boolean;
  published: string | null;
  affected: Affected[];
}

/** Without the request: it names the packages of a private repository, and errors end up in the log. */
export class OsvError extends Error {}

async function ask<T>(method: 'get' | 'post', path: string, data?: object): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await axios.request({ method, url: `${API}${path}`, data, timeout: 20_000 })).data;
    } catch (err: any) {
      const status = err.response?.status;
      if (attempt === 3 || (status && status < 500 && status !== 429)) throw new OsvError(`OSV did not answer: ${status ?? err.code ?? err.message}`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 700));
    }
  }
}

/** The reports about each package, in the order of `packages`. */
async function reportsOf(packages: Package[]): Promise<{ id: string; modified: string }[][]> {
  const found: { id: string; modified: string }[][] = packages.map(() => []);
  let open = packages.map((p, at) => ({ at, query: { package: { name: p.name, ecosystem: p.ecosystem }, version: p.version, page_token: undefined as string | undefined } }));
  while (open.length) {
    const batch = open.slice(0, PER_REQUEST);
    const { results } = await ask<{ results: any[] }>('post', '/querybatch', { queries: batch.map((q) => q.query) });
    if (results?.length !== batch.length) throw new OsvError('OSV left out answers');
    const more = batch.flatMap((q, i) => {
      found[q.at].push(...(results[i].vulns ?? []));
      return results[i].next_page_token ? [{ at: q.at, query: { ...q.query, page_token: results[i].next_page_token } }] : [];
    });
    open = [...more, ...open.slice(PER_REQUEST)];
  }
  return found;
}

/** The base score of a CVSS 3 text: https://www.first.org/cvss/v3.1/specification-document#7-1-Base-Metrics-Equations */
export function cvss3(vector: string): number | null {
  const m = Object.fromEntries(vector.split('/').map((part) => part.split(':')));
  const changed = m.S === 'C';
  const impact = { H: 0.56, L: 0.22, N: 0 } as Record<string, number>;
  const values = [
    { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[m.AV as string],
    { L: 0.77, H: 0.44 }[m.AC as string],
    (changed ? { N: 0.85, L: 0.68, H: 0.5 } : { N: 0.85, L: 0.62, H: 0.27 })[m.PR as string],
    { N: 0.85, R: 0.62 }[m.UI as string],
    impact[m.C], impact[m.I], impact[m.A],
  ];
  if (values.some((v) => v === undefined)) return null;
  const [av, ac, pr, ui, c, i, a] = values as number[];
  const base = 1 - (1 - c) * (1 - i) * (1 - a);
  const harm = changed ? 7.52 * (base - 0.029) - 3.25 * (base - 0.02) ** 15 : 6.42 * base;
  if (harm <= 0) return 0;
  const sum = harm + 8.22 * av * ac * pr * ui;
  const up = Math.round(Math.min(changed ? 1.08 * sum : sum, 10) * 100_000);
  return up % 10_000 === 0 ? up / 100_000 : (Math.floor(up / 10_000) + 1) / 10;
}

function severityOf(raw: any): Severity {
  const said = String(raw.database_specific?.severity ?? '').toLowerCase().replace('moderate', 'medium') as Severity;
  if (ORDER.includes(said)) return said;
  const vectors = [...(raw.severity ?? []), ...(raw.affected ?? []).flatMap((a: any) => a.severity ?? [])];
  const scores = vectors.filter((s: any) => s.type === 'CVSS_V3').map((s: any) => cvss3(s.score) ?? 0);
  const score = Math.max(0, ...scores);
  return score >= 9 ? 'critical' : score >= 7 ? 'high' : score >= 4 ? 'medium' : score > 0 ? 'low' : 'unknown';
}

const line = (text: unknown) => String(text ?? '').replace(/[`*#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);

function toReport(raw: any): Report | null {
  // Taken back, or only the news that nobody looks after the package any more
  const kinds = (raw.affected ?? []).map((a: any) => a.database_specific?.informational);
  if (raw.withdrawn || (kinds.length && kinds.every((kind: unknown) => kind === 'unmaintained' || kind === 'notice'))) return null;
  const affected: Report['affected'] = {};
  for (const entry of raw.affected ?? []) {
    const ranges: Affected[] = (entry.ranges ?? []).filter((r: any) => r.type !== 'GIT').flatMap((range: any) => {
      const list: Affected[] = [];
      for (const event of range.events ?? []) {
        if (event.introduced !== undefined) list.push({ from: event.introduced });
        else if (list.length && event.fixed) list[list.length - 1].fixed = event.fixed;
        else if (list.length && event.last_affected) list[list.length - 1].last = event.last_affected;
      }
      return list;
    });
    (affected[keyOf(String(entry.package?.ecosystem).split(':')[0], String(entry.package?.name))] ??= []).push(...ranges);
  }
  return {
    id: raw.id,
    aliases: raw.aliases ?? [],
    summary: line(raw.summary) || line(String(raw.details ?? '').split('\n').find((l) => l.trim() && !l.startsWith('#'))) || raw.id,
    severity: severityOf(raw),
    published: raw.published ?? null,
    affected,
  };
}

const keyOf = (ecosystem: string, name: string) => `${ecosystem} ${name.toLowerCase()}`;

/** A report is read once and again only when OSV says it changed. */
const known = new Map<string, Report | null>();
const MAX_KNOWN = 5000;

async function readReport({ id, modified }: { id: string; modified: string }): Promise<Report | null> {
  const key = `${id} ${modified}`;
  if (!known.has(key)) {
    const report = toReport(await ask('get', `/vulns/${encodeURIComponent(id)}`));
    if (known.size >= MAX_KNOWN) known.clear();
    known.set(key, report);
  }
  return known.get(key)!;
}

const isMalware = (id: string) => id.startsWith('MAL-');
/** GitHub's reports are looked through by people and name a severity. */
const rank = ({ id }: Report) => (isMalware(id) ? 0 : id.startsWith('GHSA-') ? 1 : 2);

/** Several databases describe the same hole and name each other. */
export function toHoles(reports: Report[], p: Package): Hole[] {
  const groups: Report[][] = [];
  for (const report of reports) {
    const names = new Set([report.id, ...report.aliases]);
    const same = groups.filter((group) => group.some((r) => [r.id, ...r.aliases].some((name) => names.has(name))));
    same.forEach((group) => groups.splice(groups.indexOf(group), 1));
    groups.push([...same.flat(), report]);
  }
  return groups.map((group) => {
    const sorted = [...group].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    const ranges = sorted.map((r) => r.affected[keyOf(p.ecosystem, p.name)] ?? []);
    return {
      id: sorted[0].id,
      ids: [...new Set(sorted.flatMap((r) => [r.id, ...r.aliases]))],
      summary: sorted[0].summary,
      severity: isMalware(sorted[0].id) ? 'critical' : worst(sorted.map((r) => r.severity)),
      malware: isMalware(sorted[0].id),
      published: sorted.map((r) => r.published).filter(Boolean).sort()[0] ?? null,
      affected: ranges.find((list) => list.some((range) => range.fixed)) ?? ranges.find((list) => list.length) ?? [],
    };
  });
}

export interface Checked {
  package: Package;
  holes: Hole[];
  /** The first version from here on without a known hole, or without all but `left` that nobody closed yet. */
  upgrade: string | null;
  left: number;
}

/** How often a suggested version is asked about in turn: it can have holes of its own. */
const TRIES = 6;

function suggest({ ecosystem, version }: Package, holes: Hole[]): Pick<Checked, 'upgrade' | 'left'> {
  const good = (some: Hole[]) => (some.length ? firstGood(ecosystem, version, some.map((h) => h.affected)) : null);
  const upgrade = good(holes) ?? good(holes.filter((hole) => good([hole])));
  const open = (hole: Hole) => !hole.affected.length || hole.affected.some((range) => holds(ecosystem, range, upgrade!));
  return { upgrade, left: upgrade ? holes.filter(open).length : holes.length };
}

async function holesOf(packages: Package[]): Promise<Hole[][]> {
  const lists = await reportsOf(packages);
  const wanted = new Map(lists.flat().map((r) => [`${r.id} ${r.modified}`, r]));
  const read = new Map((await mapWithConcurrency([...wanted.values()], AT_ONCE, readReport)).flatMap((r) => (r ? [[r.id, r] as const] : [])));
  return packages.map((p, i) => toHoles(lists[i].flatMap(({ id }) => read.get(id) ?? []), p));
}

/** Asks OSV about all of them; answers only with those that have a known hole. */
export async function checkPackages(packages: Package[]): Promise<Checked[]> {
  const found = await holesOf(packages);
  const result = packages.flatMap((p, i) => (found[i].length ? [{ package: p, holes: found[i], ...suggest(p, found[i]) }] : []));

  let open = result.filter((c) => c.upgrade).map((checked) => ({ checked, seen: [...checked.holes] }));
  for (let round = 0; open.length && round < TRIES; round++) {
    const next = await holesOf(open.map(({ checked }) => ({ ...checked.package, version: checked.upgrade! })));
    open = open.filter(({ checked, seen }, i) => {
      const news = next[i].filter((hole) => !seen.some((s) => s.id === hole.id));
      seen.push(...news);
      if (news.length) Object.assign(checked, suggest(checked.package, seen));
      return news.length > 0 && checked.upgrade;
    });
  }
  return result;
}
