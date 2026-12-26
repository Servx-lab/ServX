import type { Finding, Installed, Severity } from './api';

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'unknown'];

/** One package with all its holes. */
export interface PackageGroup {
  key: string;
  ecosystem: string;
  name: string;
  severity: Severity;
  malware: boolean;
  /** Each installed version once, with every file and package it comes from. */
  versions: { version: string; upgrade: string | null; left: number; files: string[]; via: string[]; direct: boolean }[];
  findings: Finding[];
}

const bySeverity = (a: { severity: Severity; malware: boolean }, b: { severity: Severity; malware: boolean }) =>
  Number(b.malware) - Number(a.malware) || SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);

const once = (list: (string | undefined)[]) => [...new Set(list.filter((item): item is string => !!item))];

function versionsOf(installed: Installed[]): PackageGroup['versions'] {
  return once(installed.map((i) => i.version)).map((version) => {
    const same = installed.filter((i) => i.version === version);
    return { version, upgrade: same[0].upgrade, left: same[0].left, files: once(same.map((i) => i.file)), via: once(same.map((i) => i.via)), direct: same.some((i) => i.direct) };
  });
}

/** The worst first: what to look at before the rest. */
export function groupByPackage(findings: Finding[]): PackageGroup[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = `${f.ecosystem} ${f.package}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => bySeverity(a, b) || a.report.localeCompare(b.report));
      return { key, ecosystem: list[0].ecosystem, name: list[0].package, severity: sorted[0].severity, malware: sorted[0].malware, versions: versionsOf(sorted.flatMap((f) => f.installed)), findings: sorted };
    })
    .sort((a, b) => bySeverity(a, b) || a.name.localeCompare(b.name));
}

/** What the product runs, what is only used while developing, and what was put aside. */
export const partsOf = (findings: Finding[]) => ({
  product: groupByPackage(findings.filter((f) => !f.hidden && !f.dev)),
  dev: groupByPackage(findings.filter((f) => !f.hidden && f.dev)),
  hidden: groupByPackage(findings.filter((f) => f.hidden)),
});
