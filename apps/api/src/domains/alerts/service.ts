import { encrypt } from '@servx/crypto';
import { NotFoundError, ValidationError } from '@servx/errors';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { KINDS, readTarget, send, SendError, type Kind } from './channels';
import { configOf, sendTo, type ChannelRow } from './deliver';
import { testMessage } from './message';

const MAX_CHANNELS = 10;
const table = () => supabaseAdmin.from('alert_channels');

/** What the page may know. The address stays on the server. */
const shown = (row: ChannelRow) => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  hint: row.hint,
  tellFixed: row.tell_fixed,
  tellPreviews: row.tell_previews,
  enabled: row.enabled,
  error: row.error,
  lastSentAt: row.last_sent_at,
});
export type ShownChannel = ReturnType<typeof shown>;

async function rowsOf(uid: string): Promise<ChannelRow[]> {
  const { data, error } = await table().select('*').eq('user_id', uid).order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

async function own(uid: string, id: string): Promise<ChannelRow> {
  const row = /^[0-9a-f-]{36}$/i.test(id) ? (await rowsOf(uid)).find((r) => r.id === id) : undefined;
  if (!row) throw new NotFoundError('This channel is no longer here.');
  return row;
}

async function change(row: ChannelRow, update: Partial<ChannelRow>): Promise<ShownChannel> {
  const { data, error } = await table().update(update).eq('id', row.id).eq('user_id', row.user_id).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('This channel is no longer here.');
  return shown(data);
}

/** What happened while a channel was off is not told afterwards. */
async function startAfresh(row: ChannelRow): Promise<Partial<ChannelRow>> {
  const { error } = await supabaseAdmin.from('alert_messages').delete().eq('channel_id', row.id).eq('user_id', row.user_id).eq('state', 'waiting');
  if (error) throw error;
  return { enabled: true, since: new Date().toISOString(), error: null };
}

const nameFrom = (input: unknown): string => String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const switches = (body: Record<string, unknown>) => ({
  ...(typeof body.tellFixed === 'boolean' && { tell_fixed: body.tellFixed }),
  ...(typeof body.tellPreviews === 'boolean' && { tell_previews: body.tellPreviews }),
});

/** Says to the user why a message did not arrive. */
const readable = (err: unknown): never => {
  throw err instanceof SendError ? new ValidationError(err.message) : err;
};

export const listChannels = async (uid: string) => (await rowsOf(uid)).map(shown);

/** Connects a channel. It is stored only after a first message arrived there. */
export async function addChannel(uid: string, body: Record<string, unknown>): Promise<ShownChannel> {
  const kind = body.kind as Kind;
  if (!Object.keys(KINDS).includes(kind)) throw new ValidationError('Choose Slack, Discord, Telegram or your own address.');
  const existing = await rowsOf(uid);
  if (existing.length >= MAX_CHANNELS) throw new ValidationError(`You can connect up to ${MAX_CHANNELS} channels.`);
  const target = await readTarget(kind, body).catch(readable);
  const config = JSON.stringify(target.config);
  if (existing.some((row) => row.kind === kind && JSON.stringify(configOf(row)) === config)) throw new ValidationError('This channel is connected already.');
  await send(kind, target.config, testMessage()).catch(readable);

  const { iv, content } = encrypt(config);
  const { data, error } = await table()
    .insert({
      user_id: uid,
      kind,
      name: nameFrom(body.name) || nameFrom(target.name),
      hint: target.hint,
      encrypted_config: content,
      iv,
      last_sent_at: null,
      ...switches(body),
    })
    .select('*')
    .single();
  if (error) throw error;
  return shown(data);
}

export async function updateChannel(uid: string, id: string, body: Record<string, unknown>): Promise<ShownChannel> {
  const row = await own(uid, id);
  const name = nameFrom(body.name);
  const update: Partial<ChannelRow> = { ...switches(body), ...(name && { name }) };
  if (body.enabled === false) update.enabled = false;
  if (body.enabled === true && !row.enabled) Object.assign(update, await startAfresh(row));
  if (!Object.keys(update).length) throw new ValidationError('There is nothing to change.');
  return change(row, update);
}

/** Sends a message now. One that arrives also ends the error shown before. */
export async function testChannel(uid: string, id: string): Promise<ShownChannel> {
  const row = await own(uid, id);
  try {
    await sendTo(row, testMessage());
  } catch (err) {
    if (err instanceof SendError) await change(row, { error: err.message });
    readable(err);
  }
  return change(row, { error: null });
}

export async function removeChannel(uid: string, id: string): Promise<void> {
  const row = await own(uid, id);
  const { error } = await table().delete().eq('id', row.id).eq('user_id', uid);
  if (error) throw error;
}
