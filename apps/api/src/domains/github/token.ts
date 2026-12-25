import axios from 'axios';

import { decrypt, encrypt, encryptWithIv } from '@servx/crypto';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { notConnected, request, toGithubError } from './client';

const HOUR = 60 * 60 * 1000;
/** Tokens of a GitHub App live 8 hours. The browser may hand one over up to an hour after GitHub made it. */
const TOKEN_LIFE = 7 * HOUR;
const EXPIRES_SOON = 5 * 60 * 1000;

const vault = () => supabaseAdmin.from('github_vault');

function encryptTokens(accessToken: string, refreshToken?: string | null, lifeMs?: number) {
  const { iv, content } = encrypt(accessToken);
  return {
    encrypted_access_token: content,
    encrypted_refresh_token: refreshToken ? encryptWithIv(refreshToken, iv).content : null,
    iv,
    token_expiry: lifeMs ? new Date(Date.now() + lifeMs).toISOString() : null,
    updated_at: new Date().toISOString(),
  };
}

async function readVault(uid: string) {
  const { data: row, error } = await vault().select('*').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  if (!row?.encrypted_access_token) throw notConnected();

  if (!row.iv) {
    // Written before tokens were encrypted: encrypt them the first time they are read
    const accessToken: string = row.encrypted_access_token;
    const refreshToken: string | null = row.encrypted_refresh_token;
    const { token_expiry, ...encrypted } = encryptTokens(accessToken, refreshToken);
    const { error: healError } = await vault().update(encrypted).eq('user_id', uid).eq('encrypted_access_token', accessToken);
    if (healError) console.error('[GitHub] Could not encrypt stored token:', healError.message);
    return { accessToken, refreshToken, expiry: row.token_expiry ? Date.parse(row.token_expiry) : null };
  }

  try {
    return {
      accessToken: decrypt({ iv: row.iv, content: row.encrypted_access_token }),
      refreshToken: row.encrypted_refresh_token ? decrypt({ iv: row.iv, content: row.encrypted_refresh_token }) : null,
      expiry: row.token_expiry ? Date.parse(row.token_expiry) : null,
    };
  } catch (err) {
    console.error('[GitHub] Decryption failed:', (err as Error).message);
    throw notConnected('The stored GitHub connection cannot be read. Connect GitHub again.');
  }
}

/** Trades the refresh token for a new pair. Null when that did not work. */
async function refresh(uid: string, seen: string): Promise<string | null> {
  // Another request may have refreshed since the caller read the vault, and a refresh token works only once
  const { accessToken, refreshToken } = await readVault(uid);
  if (accessToken !== seen) return accessToken;
  if (!refreshToken) return null;

  try {
    const { data } = await axios.request({
      method: 'post',
      url: 'https://github.com/login/oauth/access_token',
      data: {
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      },
      headers: { Accept: 'application/json' },
      timeout: 10_000,
    });
    // GitHub reports a refusal with a 200
    if (!data?.access_token) {
      console.error(`[GitHub] Refresh refused for user ${uid}: ${data?.error ?? 'no token in the answer'}`);
      if (data?.error === 'bad_refresh_token') await vault().update({ encrypted_refresh_token: null }).eq('user_id', uid);
      return null;
    }
    const { error } = await vault()
      .update(encryptTokens(data.access_token, data.refresh_token ?? refreshToken, data.expires_in ? data.expires_in * 1000 : undefined))
      .eq('user_id', uid);
    if (error) console.error(`[GitHub] Could not store the refreshed token of user ${uid}:`, error.message);
    return data.access_token;
  } catch (err) {
    console.error(`[GitHub] Refresh failed for user ${uid}:`, (err as Error).message);
    return null;
  }
}

// shortcut: one refresh at a time per server process; needs a shared lock if the API ever runs on several servers
const refreshing = new Map<string, Promise<string | null>>();

/** A token GitHub accepts now, refreshed when it is due. `refused` is one GitHub has just turned down. */
export async function getGithubToken(uid: string, refused?: string): Promise<{ accessToken: string }> {
  const { accessToken, refreshToken, expiry } = await readVault(uid);
  const wasRefused = accessToken === refused;
  // A refresh token without a known expiry: it can end any moment, so find out now
  const due = Boolean(refreshToken) && (expiry === null || expiry < Date.now() + EXPIRES_SOON);
  if (!wasRefused && !due) return { accessToken };

  if (!refreshing.has(uid)) refreshing.set(uid, refresh(uid, accessToken).finally(() => refreshing.delete(uid)));
  const fresh = await refreshing.get(uid);
  if (fresh) return { accessToken: fresh };
  if (wasRefused || (expiry !== null && expiry < Date.now())) throw notConnected('Your GitHub connection has expired. Connect it again.');
  return { accessToken };
}

/** Runs `read` with the user's token, once more with a new one if GitHub refuses it. */
export async function withGithub<T>(uid: string, read: (token: string) => Promise<T>): Promise<T> {
  const { accessToken } = await getGithubToken(uid);
  try {
    return await read(accessToken);
  } catch (err: any) {
    if (err?.response?.status !== 401) throw toGithubError(err);
  }
  const next = await getGithubToken(uid, accessToken);
  return read(next.accessToken).catch((err) => {
    throw toGithubError(err);
  });
}

/**
 * Stores the token a sign-in brought. The browser cannot tell whose it is: it may come from Google, or be
 * an old one that was replaced or disconnected since. So GitHub is asked first. False when it was not stored.
 */
export async function saveGithubToken(uid: string, accessToken: string, refreshToken?: string): Promise<boolean> {
  if (!/^gh[a-z]_/.test(accessToken)) return false;

  let account: { login?: string; id?: number } = {};
  try {
    account = (await request(accessToken, '/user')).data;
  } catch (err: any) {
    if (err?.response?.status === 401) return false;
    console.warn('[GitHub] Stored a token without checking it:', err.message);
  }

  const { error } = await vault().upsert({
    user_id: uid,
    ...(account.id && { github_id: String(account.id), github_username: account.login }),
    ...encryptTokens(accessToken, refreshToken, refreshToken ? TOKEN_LIFE : undefined),
    status: 'connected',
  });
  if (error) throw error;
  return true;
}

const appAuth = () => ({ username: process.env.GITHUB_CLIENT_ID ?? '', password: process.env.GITHUB_CLIENT_SECRET ?? '' });
const appTokenUrl = () => `https://api.github.com/applications/${process.env.GITHUB_CLIENT_ID}/token`;

/** Name of the GitHub app that made this token. */
export async function appName(accessToken: string): Promise<string | undefined> {
  const { data } = await axios.request({ method: 'post', url: appTokenUrl(), auth: appAuth(), data: { access_token: accessToken }, timeout: 10_000 });
  return data?.app?.name;
}

/** Forgets the connection, and asks GitHub to end the token too. */
export async function removeGithubToken(uid: string): Promise<void> {
  const stored = await readVault(uid).catch(() => null);
  const { error } = await vault().delete().eq('user_id', uid);
  if (error) throw error;
  if (!stored) return;
  await axios
    .request({ method: 'delete', url: appTokenUrl(), auth: appAuth(), data: { access_token: stored.accessToken }, timeout: 10_000 })
    .catch((err) => console.warn('[GitHub] Could not end the token at GitHub:', err.message));
}
