import { WENT_BACK } from '../automedic/incidents';
import { FRONTEND_URL, HOSTING_PROVIDERS } from '@servx/config';
import type { IncidentRow } from '../automedic/incidents';
import { BACKUPS, type TroubleRow } from '../backups/events';
import { PACKAGES, type NewsRow } from '../packages/events';
import { deploymentOf, UPTIME, type EventRow } from '../uptime/events';

/** What is said, before it is put into the form of Slack, Discord, … */
export interface Message {
  event: 'failed' | 'fixed' | 'test';
  title: string;
  items: Item[];
  /** Failures that did not fit. */
  more: number;
  /** Where to read on in ServX. */
  url: string;
}

export interface Item {
  id: string;
  name: string;
  /** What happened, where "name failed" does not say it. */
  title?: string;
  source: string;
  branch?: string | null;
  cause?: string;
  /** The file and line the log names. */
  place?: { text: string; url?: string };
  commit?: { sha: string; message?: string; author?: string; url?: string };
  /** How long before it broke the commit went live. */
  liveBefore?: string;
  brokenFor?: string;
  failedAt: string;
  fixedAt?: string;
  url: string;
}

const MAX_ITEMS = 5;
const PAGE = `${FRONTEND_URL}/auto-medic`;
const UPTIME_PAGE = `${FRONTEND_URL}/uptime`;
const BACKUPS_PAGE = `${FRONTEND_URL}/backups`;
const PACKAGES_PAGE = `${FRONTEND_URL}/packages`;

/** One line, and not longer than anyone reads in a chat. */
const short = (text: unknown, max: number): string => {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? '' : 's'}`;

export function duration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return unit(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return unit(Math.round(hours / 24), 'day');
  return minutes % 60 ? `${unit(hours, 'hour')} ${unit(minutes % 60, 'minute')}` : unit(hours, 'hour');
}

/** An address that is down, or whose certificate ends. */
function addressItem(row: IncidentRow, event: 'failed' | 'fixed'): Item {
  const { kind, reason, monitor_id, deployment, started_at, ended_at } = row.event as EventRow;
  const name = short(row.metadata.name, 80);
  const item: Item = { id: row.id, name, source: 'Uptime', failedAt: started_at, url: `${UPTIME_PAGE}?address=${monitor_id}` };
  if (event === 'fixed') {
    if (kind === 'certificate') return { ...item, title: `${name} has a new certificate`, fixedAt: ended_at! };
    return { ...item, title: `${name} is up again`, fixedAt: ended_at!, brokenFor: duration(Date.parse(ended_at!) - Date.parse(started_at)) };
  }
  if (kind === 'certificate') return { ...item, title: `The certificate of ${name} ends soon`, cause: short(reason, 200) };
  const live = deploymentOf({ deployment });
  return {
    ...item,
    title: `${name} is down`,
    cause: short(reason, 200),
    ...(live?.sha && {
      commit: { sha: live.sha, message: short(live.message, 100), url: live.url ?? undefined },
      liveBefore: duration(Date.parse(started_at) - Date.parse(live.at)),
    }),
  };
}

/** Packages of a repository in which holes became known. */
function packagesItem(row: IncidentRow, event: 'failed' | 'fixed'): Item {
  const found = row.event as NewsRow[];
  const name = short(row.metadata.name, 80);
  const item: Item = { id: row.id, name, source: 'Packages', failedAt: row.timestamp, url: `${PACKAGES_PAGE}?repo=${found[0].watch_id}` };
  if (event === 'fixed') return { ...item, title: `${name}: the reported holes are closed`, fixedAt: row.metadata.fixed!.at };
  const packages = new Map<string, NewsRow[]>();
  for (const f of found.filter((f) => !f.ended_at && !f.hidden_at)) packages.set(f.package, [...(packages.get(f.package) ?? []), f]);
  const list = [...packages.values()].sort((a, b) => Number(b[0].malware) - Number(a[0].malware));
  const about = ([first, ...others]: NewsRow[]) => {
    const { version, upgrade, left } = first.installed[0];
    const closed = first.malware ? 'Remove it.' : upgrade ? `Version ${upgrade} closes ${left ? 'most of it' : others.length ? 'them' : 'it'}.` : 'No version closes it yet.';
    return `${first.package} ${version}: ${short(first.summary, 110).replace(/\.$/, '')}${others.length ? ` and ${others.length} more` : ''}. ${closed}`;
  };
  return {
    ...item,
    title: list.length === 1 ? `${name}: ${list[0][0].package} ${list[0][0].malware ? 'is malware' : 'has a known hole'}` : `${name}: ${list.length} packages have known holes`,
    cause: short([...list.slice(0, 3).map(about), list.length > 3 ? `And ${list.length - 3} more.` : ''].join(' '), 600),
  };
}

/** A database without a backup, or with one that is not right. */
function backupItem(row: IncidentRow, event: 'failed' | 'fixed'): Item {
  const { state, note, plan_id } = row.event as TroubleRow;
  const name = short(row.metadata.name, 80);
  const item: Item = { id: row.id, name, source: 'Backups', failedAt: row.timestamp, url: `${BACKUPS_PAGE}?plan=${plan_id}` };
  if (event === 'fixed') return { ...item, title: `${name} is backed up again`, fixedAt: row.metadata.fixed!.at };
  return { ...item, title: state === 'failed' ? `${name} could not be backed up` : `The backup of ${name} is not right`, cause: short(note, 300) };
}

function toItem(row: IncidentRow, event: 'failed' | 'fixed'): Item {
  if (row.metadata.source === PACKAGES) return packagesItem(row, event);
  if (row.metadata.source === BACKUPS) return backupItem(row, event);
  if (row.metadata.source === UPTIME) return addressItem(row, event);
  const { diagnosis, commit, fixed, branch, sha, repo, source = '' } = row.metadata;
  const item: Item = {
    id: row.id,
    name: short(row.metadata.name ?? row.path, 100),
    source: HOSTING_PROVIDERS[source]?.label ?? 'GitHub',
    branch: branch ? short(branch, 80) : null,
    failedAt: row.timestamp,
    url: `${PAGE}?deploymentId=${encodeURIComponent(row.id)}`,
  };
  if (event === 'fixed') {
    return {
      ...item,
      fixedAt: fixed!.at,
      ...(fixed!.how === WENT_BACK && { cause: WENT_BACK }),
      brokenFor: duration(Date.parse(fixed!.at) - Date.parse(row.timestamp)),
      ...(fixed!.sha && { commit: { sha: fixed!.sha, url: repo ? `https://github.com/${repo}/commit/${fixed!.sha}` : undefined } }),
    };
  }
  return {
    ...item,
    cause: short(
      // On the page this diagnosis points at the lines below it
      diagnosis?.kind === 'unknown' ? 'The log names no cause Auto-Medic knows. ServX shows its last lines.'
      : diagnosis ? row.diagnosis
      // Until the log is read there is only what the provider said itself
      : String(row.error_message ?? '').replace(/^Deployment failed: /, ''),
      200
    ),
    ...(diagnosis?.file && {
      place: { text: short(diagnosis.line ? `${diagnosis.file}:${diagnosis.line}` : diagnosis.file, 160), url: diagnosis.fileUrl },
    }),
    ...((commit || sha) && {
      commit: { sha: commit?.sha ?? sha!, message: commit && short(commit.message, 100), author: commit && short(commit.author, 60), url: commit?.url },
    }),
  };
}

export function compose(event: 'failed' | 'fixed', rows: IncidentRow[]): Message {
  const items = rows.slice(0, MAX_ITEMS).map((row) => toItem(row, event));
  const [first] = items;
  const kinds = new Set(rows.map(({ metadata: { source } }) => ([UPTIME, PACKAGES, BACKUPS].includes(source ?? '') ? source! : 'run')));
  const [kind] = kinds.size === 1 ? kinds : ['mixed'];
  const things = { run: 'deployments or pipelines', [UPTIME]: 'addresses', [PACKAGES]: 'repositories', [BACKUPS]: 'backups' }[kind] ?? 'things';
  const page = { [UPTIME]: UPTIME_PAGE, [PACKAGES]: PACKAGES_PAGE, [BACKUPS]: BACKUPS_PAGE }[kind] ?? PAGE;
  const title =
    items.length === 1
      ? first.title ?? (event === 'failed' ? `${first.name} failed` : `${first.name} works again`)
      : event === 'fixed' ? `${rows.length} ${things} ${kind === PACKAGES || kind === 'mixed' ? 'are in order' : 'work'} again` : `${rows.length} ${things} ${kind === 'run' ? 'failed' : 'need attention'}`;
  return { event, title, items, more: rows.length - items.length, url: items.length === 1 ? first.url : page };
}

export const testMessage = (): Message => ({
  event: 'test',
  title: 'ServX is connected. Failed deployments and pipelines, addresses that are down, new holes in your packages and backups that did not work will be told here.',
  items: [],
  more: 0,
  url: PAGE,
});

// ─── In the form of each service ─────────────────────────────────────────────

/** How a service writes bold text and links, and which characters it would read as such. */
interface Style {
  escape: (text: string) => string;
  bold: (text: string) => string;
  link: (text: string, url: string) => string;
}

const ICON = { failed: '🔴', fixed: '🟢', test: '👋' };

const linesOf = (item: Item, { escape, link }: Style): string[] => {
  const linked = (text: string, url?: string) => (url ? link(escape(text), url) : escape(text));
  const { commit } = item;
  const lines: string[] = [];
  if (item.cause) lines.push(escape(item.cause));
  if (item.place) lines.push(`File: ${linked(item.place.text, item.place.url)}`);
  if (item.brokenFor) lines.push(`It was ${item.source === 'Uptime' ? 'down' : 'broken'} for ${item.brokenFor}.`);
  if (commit) {
    const about = [commit.message, commit.author && `by ${commit.author}`].filter(Boolean).join(', ');
    lines.push(`${item.liveBefore ? `Went live ${item.liveBefore} before` : 'Commit'}: ${linked(commit.sha.slice(0, 7), commit.url)}${about ? ` ${escape(about)}` : ''}`);
  }
  lines.push(`${item.source}${item.branch ? ` · branch ${escape(item.branch)}` : ''} · ${link('Open in ServX', item.url)}`);
  return lines;
};

/** One block of text per item; the title stands on its own when there are several. */
function blocks(message: Message, style: Style): string[] {
  const title = `${ICON[message.event]} ${style.bold(style.escape(message.title))}`;
  const items = message.items.map((item) => linesOf(item, style));
  if (items.length === 1) return [[title, ...items[0]].join('\n')];
  return [
    title,
    ...items.map((lines, i) => [style.bold(style.escape(message.items[i].title ?? message.items[i].name)), ...lines].join('\n')),
    ...(message.more ? [style.link(`and ${message.more} more`, message.url)] : []),
  ];
}

const html = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Slack reads <!channel> and <@name>; without < and > nobody is called by a commit message
const slackStyle: Style = { escape: html, bold: (t) => `*${t}*`, link: (t, url) => `<${url}|${t}>` };
const discordStyle: Style = {
  escape: (t) => t.replace(/[\\`*_~|[\]()<>#]/g, '\\$&'),
  bold: (t) => `**${t}**`,
  // A folder such as app/(shop) would end the link early
  link: (t, url) => `[${t}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`,
};
const telegramStyle: Style = { escape: html, bold: (t) => `<b>${t}</b>`, link: (t, url) => `<a href="${html(url).replace(/"/g, '&quot;')}">${t}</a>` };
const plain: Style = { escape: (t) => t, bold: (t) => t, link: (t, url) => `${t} (${url})` };

export const forSlack = (message: Message) => ({
  text: `${ICON[message.event]} ${html(message.title)}`,
  blocks: blocks(message, slackStyle).map((text) => ({ type: 'section', text: { type: 'mrkdwn', text } })),
  unfurl_links: false,
});

/** Discord counts the addresses of links too, and refuses a text over 4096 characters. Whole entries are left out. */
function fitting(parts: string[], message: Message): string {
  let text = parts[0];
  for (const part of parts.slice(1)) {
    if (text.length + part.length > 3900) return `${text}\n\n${discordStyle.link('and more', message.url)}`;
    text += `\n\n${part}`;
  }
  return text;
}

const COLOR = { failed: 0xd64545, fixed: 0x3f9d6b, test: 0x8a8f98 };
export const forDiscord = (message: Message) => ({
  username: 'ServX',
  embeds: [{ description: fitting(blocks(message, discordStyle), message), color: COLOR[message.event] }],
  // A commit message must not be able to call everyone in the channel
  allowed_mentions: { parse: [] },
});

export const forTelegram = (message: Message, chat: string) => ({
  chat_id: chat,
  text: blocks(message, telegramStyle).join('\n\n'),
  parse_mode: 'HTML',
  link_preview_options: { is_disabled: true },
});

/** `text` is what Mattermost and similar services show; everything else is for programs. */
export const forWebhook = (message: Message) => ({
  text: blocks(message, plain).join('\n\n'),
  event: message.event,
  title: message.title,
  url: message.url,
  sentAt: new Date().toISOString(),
  incidents: message.items,
  more: message.more,
});
