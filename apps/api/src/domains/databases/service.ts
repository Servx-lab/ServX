import { decrypt } from '@servx/crypto';
import { NotFoundError } from '@servx/errors';
import type { UserConnectionProvider } from '@servx/types';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { resolveAdapter } from './adapters';
import type { IDbAdapter } from './adapters/base.adapter';
import { withDeadline } from './adapters/shared';
import { toDatabaseError } from './errors';

/** Longer than any single step may take, for the few drivers that cannot be told when to give up. */
const DEADLINE_MS = 30_000;

export async function getDecryptedConfig(connectionId: string, ownerUid: string): Promise<{ name: string; provider: UserConnectionProvider; config: Record<string, unknown> }> {
  const { data: connection, error } = await supabaseAdmin
    .from('db_vault')
    .select('name, provider, encrypted_config, iv')
    .eq('id', connectionId)
    .eq('user_id', ownerUid)
    .maybeSingle();

  // 22P02: the id is not an id at all
  if (error && error.code !== '22P02') throw error;
  if (!connection) throw new NotFoundError('Connection not found or access denied');

  const text = connection.iv ? decrypt({ iv: connection.iv, content: connection.encrypted_config }) : connection.encrypted_config;
  return { name: connection.name, provider: connection.provider as UserConnectionProvider, config: JSON.parse(text) as Record<string, unknown> };
}

/** Runs one piece of work on a database and turns whatever the driver throws into a message for the user. */
export async function withDatabase<T>(
  provider: UserConnectionProvider,
  config: Record<string, unknown>,
  work: (adapter: IDbAdapter) => Promise<T>
): Promise<T> {
  let adapter: IDbAdapter | undefined;
  try {
    adapter = resolveAdapter(provider, config);
    return await withDeadline(work(adapter), DEADLINE_MS);
  } catch (err) {
    throw toDatabaseError(err);
  } finally {
    adapter?.close?.().catch((err) => console.warn('[databases] close failed:', err.message));
  }
}
