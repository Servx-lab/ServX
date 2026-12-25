import crypto from 'crypto';
import { ConflictError, NotFoundError, ValidationError } from '@servx/errors';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { canSwitch, getTeamGrant } from '../admin/service';
import { request } from '../github/client';
import { withGithub } from '../github/token';
import { auditEmitter } from '../operations/auditEmitter';
import { rememberStatus } from './status';

const COLUMNS =
  'github_repo_id, github_repo_full_name, servx_pin, is_maintenance, verification_status, created_at, maintenance_changed_at, maintenance_changed_by, seen_origins';

const table = () => supabaseAdmin.from('servx_repositories');
const notFound = () => new NotFoundError('This maintenance switch does not exist, or it was not shared with you.');

/** Creates the maintenance switch of a repository, under the name GitHub gives it today. */
export async function registerRepository(userId: string, githubRepoId: string): Promise<{ servx_pin: string }> {
  if (!/^\d+$/.test(githubRepoId)) throw new ValidationError('Select a GitHub repository.');
  const { data: repo } = await withGithub(userId, (token) => request(token, `/repositories/${githubRepoId}`));

  const { data, error } = await table()
    .insert({
      user_uuid: userId,
      github_repo_id: githubRepoId,
      github_repo_full_name: repo.full_name,
      servx_pin: `svx_${crypto.randomBytes(12).toString('hex')}`,
    })
    .select('servx_pin')
    .single();

  if (error?.code === '23505') throw new ConflictError('This repository already has a maintenance switch.');
  if (error) throw error;
  return { servx_pin: data.servx_pin };
}

/** The user's own switches, and the ones the team owner lets them use. */
export async function getUserRepositories(userId: string) {
  const { data: own, error } = await table().select(COLUMNS).eq('user_uuid', userId).order('created_at', { ascending: false });
  if (error) throw error;

  try {
    const grant = await getTeamGrant(userId);
    if (!grant) return own;
    const { data, error: sharedError } = await table()
      .select(COLUMNS)
      .eq('user_uuid', grant.ownerId)
      .eq('verification_status', 'VERIFIED')
      .order('created_at', { ascending: false });
    if (sharedError) throw sharedError;
    return [...own, ...data.filter((r: any) => canSwitch(grant.permissions, r.servx_pin)).map((r: any) => ({ ...r, shared: true }))];
  } catch (err: any) {
    // The user's own switches must work whatever happens to the rest
    console.error('[Repositories] Could not read the shared switches:', err.message);
    return own;
  }
}

export async function toggleMaintenance(user: { id: string; email: string }, pin: string, isMaintenance: boolean) {
  const flip = async (ownerId: string) => {
    const { data, error } = await table()
      .update({
        is_maintenance: isMaintenance,
        maintenance_changed_at: new Date().toISOString(),
        maintenance_changed_by: user.email,
        updated_at: new Date().toISOString(),
      })
      .eq('user_uuid', ownerId)
      .eq('servx_pin', pin)
      .select(COLUMNS)
      .maybeSingle();
    // The database refuses to switch on what no app is connected to
    if (error?.code === '23514') throw new ConflictError('Connect your app with the CLI first. The switch unlocks after that.');
    if (error) throw error;
    return data;
  };

  let repo = await flip(user.id);
  if (!repo) {
    const grant = await getTeamGrant(user.id);
    if (!grant || !canSwitch(grant.permissions, pin)) throw notFound();
    repo = await flip(grant.ownerId);
    if (!repo) throw notFound();
    repo = { ...repo, shared: true };
  }

  rememberStatus(pin, isMaintenance);
  auditEmitter.log(user.email, 'maintenance', `Switched maintenance ${isMaintenance ? 'on' : 'off'} for ${repo.github_repo_full_name}`);
  return repo;
}

/** Only the owner's own switch, and only while it is off: apps would otherwise come back without anyone deciding it. */
export async function removeRepository(userId: string, pin: string): Promise<void> {
  const mine = () => table().select('is_maintenance').eq('user_uuid', userId).eq('servx_pin', pin).maybeSingle();

  const { data, error } = await table().delete().eq('user_uuid', userId).eq('servx_pin', pin).eq('is_maintenance', false).select('servx_pin');
  if (error) throw error;
  if (!data.length) {
    const { data: left, error: readError } = await mine();
    if (readError) throw readError;
    if (!left) throw notFound();
    throw new ConflictError('Switch maintenance off first.');
  }
  rememberStatus(pin, null);
}
