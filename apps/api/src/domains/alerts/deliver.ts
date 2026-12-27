import { decrypt } from '@servx/crypto';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import type { IncidentRow } from '../automedic/incidents';
import { asTrouble, TROUBLE_COLUMNS, type TroubleRow } from '../backups/events';
import { asIncidents, NEWS_COLUMNS, type NewsRow } from '../packages/events';
import { asIncident, EVENT_COLUMNS, type EventRow } from '../uptime/events';
import { KINDS, send, SendError, type Config, type Kind } from './channels';
import { compose, type Message } from './message';
import { oncePerThing, plan, type Channel, type Told } from './plan';

export interface ChannelRow extends Channel {
  kind: Kind;
  name: string;
  hint: string;
  encrypted_config: string;
  iv: string;
  enabled: boolean;
  error: string | null;
  created_at: string;
}

const MINUTE = 60_000;
/** How long to wait after each attempt that failed. After the last one the message is given up. */
const WAITS = [1, 5, 15, 60, 60].map((minutes) => minutes * MINUTE);
const KEEP_DONE = 7 * 24 * 60 * MINUTE;

const channels = () => supabaseAdmin.from('alert_channels');
const messages = () => supabaseAdmin.from('alert_messages');
const at = (ms: number) => new Date(ms).toISOString();

export const configOf = (row: Pick<ChannelRow, 'encrypted_config' | 'iv'>): Config => JSON.parse(decrypt({ iv: row.iv, content: row.encrypted_config }));

/** A database that does not answer stops the round. The next one starts from what is stored. */
async function must<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as T;
}

/** Takes the messages for this server, before anything is sent. Another server gets the ones it was faster with. */
async function claim(channel: ChannelRow, entries: { row: IncidentRow; told?: Told }[]): Promise<Told[]> {
  const fresh = entries.filter((e) => !e.told);
  const claimed = fresh.length
    ? await must<Told[]>(
        messages()
          .upsert(
            fresh.map(({ row }) => ({
              channel_id: channel.id,
              run_id: row.metadata.runId!,
              user_id: channel.user_id,
              thing: row.metadata.group ?? '',
              sha: row.metadata.sha ?? null,
              state: 'waiting',
              attempts: 1,
              next_try: at(Date.now() + WAITS[0]),
            })),
            { onConflict: 'channel_id,run_id', ignoreDuplicates: true }
          )
          .select('*')
      )
    : [];
  for (const { told } of entries) {
    if (!told) continue;
    claimed.push(
      ...(await must<Told[]>(
        messages()
          .update({ attempts: told.attempts + 1, next_try: at(Date.now() + (WAITS[told.attempts] ?? WAITS[0])) })
          .eq('channel_id', channel.id)
          .eq('run_id', told.run_id)
          .eq('attempts', told.attempts)
          .eq('state', told.state)
          .select('*')
      ))
    );
  }
  return claimed;
}

const mark = (channel: ChannelRow, told: Told[], change: Partial<Told>) =>
  told.length ? must(messages().update(change).eq('channel_id', channel.id).in('run_id', told.map((m) => m.run_id)).select('run_id')) : null;

/** False when the channel cannot be used any more. */
async function deliver(channel: ChannelRow, entries: { row: IncidentRow; told?: Told }[], event: 'failed' | 'fixed'): Promise<boolean> {
  if (!entries.length) return true;
  const claimed = await claim(channel, entries);
  if (!claimed.length) return true;
  const runs = new Set(claimed.map((m) => m.run_id));
  const rows = entries.map((e) => e.row).filter((row) => runs.has(row.metadata.runId!));
  try {
    await send(channel.kind, configOf(channel), compose(event, event === 'fixed' ? oncePerThing(rows) : rows.reverse()));
  } catch (err) {
    return !(await failed(channel, claimed, err));
  }
  await mark(channel, claimed, { state: event === 'fixed' ? 'done' : 'told', attempts: 0, next_try: at(Date.now()) });
  await must(channels().update({ last_sent_at: at(Date.now()), error: null }).eq('id', channel.id).select('id'));
  console.log(`[Alerts] ${KINDS[channel.kind]} channel ${channel.id} was told about ${claimed.length} ${event}`);
  return true;
}

/** Notes why a message did not arrive. True when the channel was switched off for it. */
async function failed(channel: ChannelRow, claimed: Told[], err: unknown): Promise<boolean> {
  const known = err instanceof SendError;
  const reason = known ? err.message : 'The message could not be made. This is a fault of ServX.';
  const { gone = false, useless = !known, retryAfter } = known ? err.problem : {};
  console.warn(`[Alerts] ${KINDS[channel.kind]} channel ${channel.id}: ${known ? reason : (err as Error).message}`);
  const last = claimed.filter((m) => useless || m.attempts >= WAITS.length);
  await mark(channel, last, { state: 'done' });
  if (retryAfter) await mark(channel, claimed.filter((m) => !last.includes(m)), { next_try: at(Date.now() + retryAfter * 1000) });
  await must(channels().update({ error: reason, ...(gone && { enabled: false }) }).eq('id', channel.id).select('id'));
  return gone;
}

async function tellUser(uid: string, own: ChannelRow[]): Promise<void> {
  const [incidents, events, holes, backups, told] = await Promise.all([
    must<IncidentRow[]>(
      supabaseAdmin
        .from('incidents')
        .select('id, user_id, connection_id, timestamp, status, path, error_message, diagnosis, metadata')
        .eq('user_id', uid)
        .eq('method', 'DEPLOY')
    ),
    must<unknown>(
      supabaseAdmin.from('monitor_events').select(EVENT_COLUMNS).eq('user_id', uid).order('started_at', { ascending: false })
    ) as Promise<EventRow[]>,
    must<unknown>(
      supabaseAdmin.from('package_findings').select(NEWS_COLUMNS).eq('user_id', uid).not('news_at', 'is', null).order('news_at', { ascending: false })
    ) as Promise<NewsRow[]>,
    must<unknown>(
      supabaseAdmin.from('backup_runs').select(TROUBLE_COLUMNS).eq('user_id', uid).or('state.eq.failed,test.eq.broken').order('ended_at', { ascending: false })
    ) as Promise<TroubleRow[]>,
    must<Told[]>(messages().select('*').eq('user_id', uid)),
  ]);
  for (const channel of own) {
    const { failed: broken, fixed, over } = plan(channel, [...incidents, ...events.map(asIncident), ...asIncidents(holes), ...backups.map(asTrouble)], told);
    await mark(channel, over, { state: 'done' });
    if (await deliver(channel, broken, 'failed')) await deliver(channel, fixed, 'fixed');
  }
}

const running = new Map<string, { again: boolean }>();

/** Tells a user's channels what is new. Called as soon as something changed; a call during a round starts another one after it. */
export async function alertUser(uid: string, own?: ChannelRow[]): Promise<void> {
  const round = running.get(uid);
  if (round) {
    round.again = true;
    return;
  }
  const state = { again: false };
  running.set(uid, state);
  try {
    do {
      state.again = false;
      const list = own ?? (await must<ChannelRow[]>(channels().select('*').eq('user_id', uid).eq('enabled', true)));
      own = undefined;
      if (list.length) await tellUser(uid, list);
    } while (state.again);
  } catch (err: any) {
    console.error(`[Alerts] ${uid} could not be told:`, err.message);
  } finally {
    running.delete(uid);
  }
}

let cleaned = 0;

/** Everyone's channels: for retries, for what was collected, and for what a restart interrupted. */
export async function alertEveryone(): Promise<void> {
  // shortcut: reads at most 1000 channels, one user after the other; share the users out before there are that many
  const all = await must<ChannelRow[]>(channels().select('*').eq('enabled', true));
  const users = new Map<string, ChannelRow[]>();
  for (const row of all) users.set(row.user_id, [...(users.get(row.user_id) ?? []), row]);
  for (const [uid, own] of users) await alertUser(uid, own);

  if (Date.now() - cleaned > 60 * MINUTE) {
    cleaned = Date.now();
    await must(messages().delete().eq('state', 'done').lt('created_at', at(Date.now() - KEEP_DONE)).select('run_id'));
  }
}

export const sendTo = (row: ChannelRow, message: Message) => send(row.kind, configOf(row), message);
