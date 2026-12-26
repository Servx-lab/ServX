import { NotFoundError, ValidationError } from '@servx/errors';
import { isIP } from 'net';

import { isPublicAddress } from '../../utils/publicNetwork';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { getAssets } from '../exposure/service';
import { deploymentOf, EVENT_COLUMNS, type EventRow } from './events';
import type { Monitor } from './judge';
import { checkMonitors, hostingAccounts } from './watch';

const MAX_MONITORS = 20;
const MAX_EVENTS = 100;
const table = () => supabaseAdmin.from('monitors');

interface History {
  monitor_id: string;
  hours: { at: string; checks: number; failures: number; ms: number | null; slowest: number }[];
  days: { at: string; checks: number; failures: number }[];
}

const shown = (row: Monitor, history?: History) => ({
  id: row.id,
  url: row.url,
  name: row.name,
  expectStatus: row.expect_status,
  expectText: row.expect_text,
  enabled: row.enabled,
  state: row.state,
  /** A check said something else than the state, and is being repeated. */
  unsure: row.streak > 0,
  since: row.failing_since,
  checkedAt: row.checked_at,
  answerMs: row.answer_ms,
  status: row.status,
  reason: row.reason,
  certExpires: row.cert_expires,
  hours: history?.hours ?? [],
  days: history?.days ?? [],
});

const shownEvent = (event: EventRow) => ({
  id: event.id,
  monitorId: event.monitor_id,
  name: event.monitors.name,
  kind: event.kind,
  startedAt: event.started_at,
  endedAt: event.ended_at,
  endedHow: event.ended_how,
  reason: event.reason,
  deployment: deploymentOf(event),
});

async function rowsOf(uid: string): Promise<Monitor[]> {
  const { data, error } = await table().select('*').eq('user_id', uid).order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

async function own(uid: string, id: string): Promise<Monitor> {
  const row = /^[0-9a-f-]{36}$/i.test(id) ? (await rowsOf(uid)).find((r) => r.id === id) : undefined;
  if (!row) throw new NotFoundError('This address is no longer here.');
  return row;
}

/** The address in one spelling, so that it cannot be watched twice. */
export function readAddress(input: unknown): URL {
  const text = String(input ?? '').trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new ValidationError('This is not a web address. It looks like https://example.com.');
  }
  if (!/^https?:$/.test(url.protocol)) throw new ValidationError('The address must begin with https:// or http://.');
  if (url.username || url.password) throw new ValidationError('Leave out the name and password. ServX looks at the address the way a visitor does.');
  if (url.href.length > 500) throw new ValidationError('This address is too long.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.') || /\.(local|localhost|internal)$/.test(host)) {
    throw new ValidationError('ServX can only watch addresses on the public internet.');
  }
  url.hash = '';
  return url;
}

function readExpected(body: Record<string, unknown>): Partial<Pick<Monitor, 'expect_status' | 'expect_text'>> {
  const expected: ReturnType<typeof readExpected> = {};
  if (body.expectStatus !== undefined) {
    const status = body.expectStatus === null || body.expectStatus === '' ? null : Number(body.expectStatus);
    if (status !== null && !(Number.isInteger(status) && status >= 200 && status <= 599)) throw new ValidationError('A status is a number from 200 to 599.');
    expected.expect_status = status;
  }
  if (body.expectText !== undefined) expected.expect_text = String(body.expectText ?? '').trim().slice(0, 200) || null;
  return expected;
}

const nameFrom = (input: unknown): string => String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);

/** Lets the watcher look now instead of at its next round. The page asks again by itself. */
const lookNow = () => void checkMonitors().catch((err) => console.error('[Uptime] The first check failed:', err.message));

export async function getUptime(uid: string) {
  const [rows, history, events] = await Promise.all([
    rowsOf(uid),
    supabaseAdmin.rpc('monitor_history', { p_user: uid }),
    supabaseAdmin.from('monitor_events').select(EVENT_COLUMNS).eq('user_id', uid).order('started_at', { ascending: false }).limit(MAX_EVENTS),
  ]);
  if (history.error) throw history.error;
  if (events.error) throw events.error;
  const byId = new Map((history.data as History[]).map((h) => [h.monitor_id, h]));
  return { monitors: rows.map((row) => shown(row, byId.get(row.id))), events: (events.data as unknown as EventRow[]).map(shownEvent), limit: MAX_MONITORS };
}

/** Addresses ServX knows from the hosting accounts and Exposure Analysis, and does not watch yet. */
export async function getSuggestions(uid: string) {
  const [rows, accounts, assets] = await Promise.all([rowsOf(uid), hostingAccounts(uid), getAssets(uid)]);
  const watched = new Set(rows.map((row) => new URL(row.url).hostname));
  const found = [
    ...accounts.flatMap((account) => account.services.filter((s) => s.url).map((s) => ({ url: s.url!, name: s.name, from: account.alias }))),
    ...assets
      .filter((a: any) => ['DOMAIN', 'SUBDOMAIN'].includes(a.asset_type) && a.metadata?.checks?.includes('web_headers'))
      .map((a: any) => ({ url: `https://${a.value}`, name: String(a.value), from: 'Exposure Analysis' })),
  ];
  return found.flatMap((entry) => {
    try {
      const { hostname, href } = readAddress(entry.url);
      if (watched.has(hostname)) return [];
      watched.add(hostname);
      return [{ ...entry, url: href }];
    } catch {
      return [];
    }
  });
}

export async function addMonitor(uid: string, body: Record<string, unknown>) {
  const url = readAddress(body.url);
  const expected = readExpected(body);
  const existing = await rowsOf(uid);
  if (existing.length >= MAX_MONITORS) throw new ValidationError(`You can watch up to ${MAX_MONITORS} addresses.`);
  const path = url.pathname === '/' ? '' : url.pathname;
  const { data, error } = await table()
    .insert({ user_id: uid, url: url.href, name: nameFrom(body.name) || nameFrom(url.host + path), ...expected })
    .select('*')
    .single();
  if (error?.code === '23505') throw new ValidationError('This address is watched already.');
  if (error) throw error;
  lookNow();
  return shown(data);
}

export async function updateMonitor(uid: string, id: string, body: Record<string, unknown>) {
  const row = await own(uid, id);
  const name = nameFrom(body.name);
  const expected = readExpected(body);
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : row.enabled;
  const update: Partial<Monitor> = { ...(name && { name }), ...expected, enabled };
  const restart =
    enabled !== row.enabled ||
    (expected.expect_status !== undefined && expected.expect_status !== row.expect_status) ||
    (expected.expect_text !== undefined && expected.expect_text !== row.expect_text);
  if (restart) {
    // What was found before was found under other conditions. A check that is under way is dropped, as next_check changes.
    Object.assign(update, { state: 'waiting', streak: 0, failing_since: null, reason: null, status: null, answer_ms: null, next_check: new Date().toISOString() });
  }
  const { data, error } = await table().update(update).eq('id', row.id).eq('user_id', uid).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('This address is no longer here.');
  if (restart) {
    const { error: failed } = await supabaseAdmin
      .from('monitor_events')
      .update({ ended_at: new Date().toISOString(), ended_how: 'stopped' })
      .eq('monitor_id', row.id)
      .eq('user_id', uid)
      .eq('kind', 'down')
      .is('ended_at', null);
    if (failed) throw failed;
    if (enabled) lookNow();
  }
  return shown(data);
}

export async function removeMonitor(uid: string, id: string): Promise<void> {
  const row = await own(uid, id);
  const { error } = await table().delete().eq('id', row.id).eq('user_id', uid);
  if (error) throw error;
}
