import type { NextFunction, Request, Response } from 'express';

import { HOSTING_DB_NAME_TO_KEY, HOSTING_PROVIDERS } from '@servx/config';
import { isAppError, NotFoundError, ValidationError } from '@servx/errors';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { list, NOT_CONNECTED } from '../github/client';
import { fetchStatus } from '../github/service';
import { withGithub } from '../github/token';
import { readVaultConfig } from '../webhooks/providerWebhooks';
import { getAppStatus, missingPermissions } from './githubApp';
import { checkGithub, getWatch } from './githubWatch';
import { checkHosting } from './hostingWatch';
import { getIncident, listIncidents, setIncidentStatus } from './incidents';
import { investigate } from './investigate';

const handle = (answer: (req: Request, uid: string) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.json(await answer(req, req.user!.uid));
  } catch (error) {
    next(error);
  }
};

export const getIncidents = handle(async (_req, uid) => ({ incidents: await listIncidents(uid) }));

async function githubStatus(uid: string) {
  try {
    const { login, app, installations } = await withGithub(uid, async (token) => {
      const [status, installed] = await Promise.all([
        fetchStatus(token),
        token.startsWith('ghu_') ? list(token, '/user/installations', { key: 'installations' }).then((l) => l.rows, () => []) : [],
      ]);
      return { ...status, installations: installed };
    });
    return {
      connected: true as const,
      login,
      installUrl: app?.url ?? null,
      // Public repositories can be read without the app being installed
      installed: app ? app.installed : true,
      accounts: installations.map((i: any) => ({
        name: i.account?.login ?? 'unknown',
        allRepositories: i.repository_selection === 'all',
        url: i.html_url,
        missing: missingPermissions(i.permissions).map(({ name, why }) => ({ name, why })),
      })),
    };
  } catch (err) {
    if (isAppError(err) && err.code === NOT_CONNECTED) return { connected: false as const };
    // What GitHub does not answer now must not hide the rest
    return { connected: true as const, installUrl: null, installed: true, accounts: [], watch: { repos: [], refused: [], error: (err as Error).message } };
  }
}

async function hostingAccounts(uid: string) {
  const { data, error } = await supabaseAdmin.from('hosting_vault').select('id, alias, provider, encrypted_config, iv').eq('user_id', uid);
  if (error) throw error;
  return (data ?? []).map((row: any) => {
    let instant = false;
    try {
      instant = Boolean(readVaultConfig(row).webhookId);
    } catch {
      // The Hosting page tells the user that this key cannot be read
    }
    return { id: row.id, name: row.alias, provider: HOSTING_PROVIDERS[HOSTING_DB_NAME_TO_KEY[row.provider]]?.label ?? row.provider, instant };
  });
}

/** What is watched, how fast, and what is missing for it. */
export const getStatus = handle(async (_req, uid) => {
  const [github, hosting] = await Promise.all([githubStatus(uid), hostingAccounts(uid)]);
  return { github: { watch: getWatch(uid) ?? null, ...github, instant: Boolean(getAppStatus()?.instant) }, hosting };
});

export const checkNow = handle(async (_req, uid) => {
  await Promise.all([checkGithub(uid), checkHosting(uid)]);
  return { incidents: await listIncidents(uid) };
});

async function own(req: Request, uid: string) {
  const row = await getIncident(uid, String(req.params.id));
  if (!row) throw new NotFoundError('This incident is no longer here.');
  return row;
}

export const updateStatus = handle(async (req, uid) => {
  const status = req.body?.status;
  if (status !== 'ACTIVE' && status !== 'RESOLVED') throw new ValidationError('An incident is either ACTIVE or RESOLVED.');
  await setIncidentStatus(await own(req, uid), status);
  return { incident: await getIncident(uid, String(req.params.id)) };
});

/** Reads the log once more, for example after an account was connected. */
export const readAgain = handle(async (req, uid) => {
  const row = await own(req, uid);
  await investigate({ ...row, metadata: { ...row.metadata, attempts: 2 } });
  return { incident: await getIncident(uid, row.id) };
});
