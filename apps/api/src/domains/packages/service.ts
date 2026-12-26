import { NotFoundError, ValidationError } from '@servx/errors';

import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { request } from '../github/client';
import { withGithub } from '../github/token';
import type { Finding } from './events';
import { checkWatches, every, type Watch } from './watch';

const MAX_WATCHES = 30;
const watches = () => supabaseAdmin.from('package_watches');
const findings = () => supabaseAdmin.from('package_findings');
const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

const shownFinding = (f: Finding) => ({
  id: f.id,
  ecosystem: f.ecosystem,
  package: f.package,
  report: f.report,
  cve: f.names.find((name) => name.startsWith('CVE-')) ?? null,
  summary: f.summary,
  severity: f.severity,
  malware: f.malware,
  dev: f.dev,
  installed: f.installed,
  foundAt: f.found_at,
  hidden: Boolean(f.hidden_at),
});

const shown = (watch: Watch, found: Finding[] = []) => ({
  id: watch.id,
  repo: watch.repo,
  private: watch.private,
  /** Set when a check worked, emptied when one is asked for. */
  checking: !watch.signature && !watch.error,
  checkedAt: watch.checked_at,
  files: watch.files,
  error: watch.error,
  findings: found.map(shownFinding),
});

async function own(uid: string, id: string): Promise<Watch> {
  const { data, error } = isId(id) ? await watches().select('*').eq('id', id).eq('user_id', uid).maybeSingle() : { data: null, error: null };
  if (error) throw error;
  if (!data) throw new NotFoundError('This repository is no longer watched.');
  return data;
}

/** Lets the watcher look now instead of at its next round. The page asks again by itself. */
const lookNow = () => void checkWatches().catch((err) => console.error('[Packages] The check could not start:', err.message));

export async function getPackages(uid: string) {
  const [rows, open] = await Promise.all([
    watches().select('*').eq('user_id', uid).order('created_at', { ascending: true }),
    every<Finding>((from, to) => findings().select('*').eq('user_id', uid).is('ended_at', null).order('id').range(from, to)),
  ]);
  if (rows.error) throw rows.error;
  const byWatch = new Map<string, Finding[]>();
  for (const finding of open) byWatch.set(finding.watch_id, [...(byWatch.get(finding.watch_id) ?? []), finding]);
  return { watches: (rows.data as Watch[]).map((row) => shown(row, byWatch.get(row.id))), limit: MAX_WATCHES };
}

export async function addWatch(uid: string, body: Record<string, unknown>) {
  const name = String(body.repo ?? '').trim();
  if (!/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(name) || /(^|\/)\.+(\/|$)/.test(name)) throw new ValidationError('This is not the name of a GitHub repository.');
  const { count, error: failed } = await watches().select('id', { count: 'exact', head: true }).eq('user_id', uid);
  if (failed) throw failed;
  if ((count ?? 0) >= MAX_WATCHES) throw new ValidationError(`You can watch up to ${MAX_WATCHES} repositories.`);
  // Only what the user can see at GitHub, under the name GitHub gives it
  const { data: repo } = await withGithub(uid, (token) => request(token, `/repos/${name}`));
  const { data, error } = await watches().insert({ user_id: uid, repo: repo.full_name, private: repo.private, pushed_at: repo.pushed_at }).select('*').single();
  if (error?.code === '23505') throw new ValidationError('This repository is watched already.');
  if (error) throw error;
  lookNow();
  return shown(data);
}

export async function checkNow(uid: string, id: string): Promise<void> {
  const watch = await own(uid, id);
  const { error } = await watches().update({ next_check: new Date().toISOString(), signature: null, error: null }).eq('id', watch.id).eq('user_id', uid);
  if (error) throw error;
  lookNow();
}

export async function removeWatch(uid: string, id: string): Promise<void> {
  const watch = await own(uid, id);
  const { error } = await watches().delete().eq('id', watch.id).eq('user_id', uid);
  if (error) throw error;
}

/** Puts a finding aside, or back. */
export async function hideFinding(uid: string, id: string, body: Record<string, unknown>): Promise<void> {
  if (typeof body.hidden !== 'boolean') throw new ValidationError('Say whether it is to be hidden.');
  const { data, error } = isId(id)
    ? await findings().update({ hidden_at: body.hidden ? new Date().toISOString() : null }).eq('id', id).eq('user_id', uid).select('id')
    : { data: [], error: null };
  if (error) throw error;
  if (!data?.length) throw new NotFoundError('This finding is no longer here.');
}
