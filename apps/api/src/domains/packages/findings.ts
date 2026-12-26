import crypto from 'crypto';

import type { Finding, Installed } from './events';
import type { Checked } from './osv';
import { worst } from './osv';

type Known = Pick<Finding, 'id' | 'ecosystem' | 'package' | 'names' | 'severity' | 'malware' | 'dev' | 'found_at' | 'news_at'>;
type Fresh = Omit<Finding, 'watch_id' | 'user_id' | 'hidden_at' | 'ended_at'>;

const MAX_INSTALLED = 20;

/** Worth a message: an attack, or a serious hole in what the product runs. The rest waits on the page. */
export const isUrgent = ({ malware, dev, severity }: Pick<Finding, 'malware' | 'dev' | 'severity'>) => malware || (!dev && (severity === 'critical' || severity === 'high'));

/**
 * One finding for each hole and package, however many versions and files have it.
 * `first`: the first look at a repository. The user is on the page then, and years of holes are no news.
 */
export function toFindings(files: { path: string; checked: Checked[] }[], known: Known[], first: boolean, now = new Date().toISOString()): Fresh[] {
  const findings: Fresh[] = [];
  for (const { path, checked } of files) {
    for (const { package: p, holes, upgrade, left } of checked) {
      const place: Installed = { version: p.version, file: path, dev: p.dev, ...(p.direct !== undefined && { direct: p.direct }), ...(p.via && { via: p.via }), upgrade, left };
      for (const hole of holes) {
        const same = findings.find((f) => f.ecosystem === p.ecosystem && f.package === p.name && f.names.some((name) => hole.ids.includes(name)));
        if (same) {
          if (!same.installed.some((i) => i.version === p.version && i.file === path) && same.installed.length < MAX_INSTALLED) same.installed.push(place);
          same.dev &&= p.dev;
          same.severity = worst([same.severity, hole.severity]);
          same.names = [...new Set([...same.names, ...hole.ids])];
          continue;
        }
        findings.push({
          id: crypto.randomUUID(), ecosystem: p.ecosystem, package: p.name, report: hole.id, names: hole.ids, summary: hole.summary,
          severity: hole.severity, malware: hole.malware, dev: p.dev, installed: [place], found_at: now, news_at: null,
        });
      }
    }
  }
  const open = [...known];
  return findings.map((finding) => {
    const at = open.findIndex((k) => k.ecosystem === finding.ecosystem && k.package === finding.package && k.names.some((name) => finding.names.includes(name)));
    // What the product runs comes first: it is what the page and a message name
    finding.installed.sort((a, b) => Number(a.dev) - Number(b.dev));
    if (at < 0) return { ...finding, news_at: isUrgent(finding) && (!first || finding.malware) ? now : null };
    const [old] = open.splice(at, 1);
    // Known before, and serious only since today
    const news_at = old.news_at ?? (isUrgent(finding) && !isUrgent(old) ? now : null);
    return { ...finding, id: old.id, found_at: old.found_at, news_at };
  });
}
