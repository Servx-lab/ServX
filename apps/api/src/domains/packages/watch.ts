import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { alertUser } from '../alerts/deliver';
import { mapWithConcurrency } from '../exposure/discovery';
import { NOT_CONNECTED } from '../github/client';
import { withGithub } from '../github/token';
import { auditEmitter } from '../operations/auditEmitter';
import type { Finding } from './events';
import { toFindings } from './findings';
import { checkPackages, OsvError } from './osv';
import { readRepository, type FileInfo } from './repository';

// shortcut: two repositories at a time, as a lock file can take a lot of memory; several servers can share them (claim_package_watches allows it)
const AT_ONCE = 2;
const PER_ROUND = 10;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const KEEP_ENDED = 90 * DAY;

/** A row of package_watches. */
export interface Watch {
  id: string;
  user_id: string;
  repo: string;
  private: boolean;
  next_check: string;
  checked_at: string | null;
  pushed_at: string | null;
  signature: string | null;
  files: FileInfo[];
  error: string | null;
}

const watches = () => supabaseAdmin.from('package_watches');
const at = (ms: number) => new Date(ms).toISOString();

async function must<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

/** All rows, as the database hands out at most a thousand at once. */
export async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = (await must(page(rows.length, rows.length + 999))) as T[];
    rows.push(...next);
    if (next.length < 1000) return rows;
  }
}

const openFindings = (watch: string) =>
  every<Finding>((from, to) => supabaseAdmin.from('package_findings').select('*').eq('watch_id', watch).is('ended_at', null).order('id').range(from, to));

async function checkWatch(watch: Watch): Promise<void> {
  const now = Date.now();
  const isFresh = Boolean(watch.checked_at) && now - Date.parse(watch.checked_at!) < DAY - MINUTE;
  const seen = await withGithub(watch.user_id, (token) => readRepository(token, watch.repo, isFresh ? watch.signature : null));
  const save = (set: Partial<Watch>, findings: object[] | null, kept: string[] = []) =>
    must<boolean>(
      supabaseAdmin.rpc('save_package_check', {
        p_id: watch.id, p_claim: watch.next_check, p_findings: findings, p_kept: kept,
        p_set: { private: seen.private, pushed_at: seen.pushedAt, signature: seen.signature, ...set },
      })
    );
  // The push left the lock files alone
  if (!seen.files) return void (await save({ files: watch.files, checked_at: watch.checked_at, next_check: at(Date.parse(watch.checked_at!) + DAY) }, null));

  // A package that several lock files name is asked about once
  const unique = new Map(seen.files.flatMap((file) => file.list.map((p) => [`${p.ecosystem} ${p.name} ${p.version}`, p] as const)));
  const answers = new Map((await checkPackages([...unique.values()])).map((c) => [`${c.package.ecosystem} ${c.package.name} ${c.package.version}`, c]));
  const known = await openFindings(watch.id);
  const findings = toFindings(
    seen.files.map((file) => ({
      path: file.path,
      checked: file.list.flatMap((p) => {
        const answer = answers.get(`${p.ecosystem} ${p.name} ${p.version}`);
        return answer ? [{ ...answer, package: p }] : [];
      }),
    })),
    known,
    !watch.checked_at
  );
  const unread = new Set(seen.files.filter((file) => file.problem).map((file) => file.path));
  const ids = new Set(findings.map((f) => f.id));
  const kept = known.filter((f) => !ids.has(f.id) && f.installed.some((i) => unread.has(i.file))).map((f) => f.id);
  const files = seen.files.map(({ list, ...file }) => file);
  if (!(await save({ files, checked_at: at(now), next_check: at(now + DAY) }, findings, kept))) return;

  const before = new Set(known.filter((f) => f.news_at).map((f) => f.id));
  const news = findings.filter((f) => f.news_at && !before.has(f.id)).length;
  const ended = known.filter((f) => !ids.has(f.id) && !kept.includes(f.id)).length;
  console.log(`[Packages] ${watch.id}: ${unique.size} packages in ${files.length} files, ${findings.length} known holes, ${news} to tell, ${ended} closed`);
  if (news) auditEmitter.log(watch.user_id, 'incident', `🚨 ${watch.repo}: ${news} new serious ${news === 1 ? 'hole' : 'holes'} in its packages`);
  if (news || ended) await alertUser(watch.user_id);
}

/** Why it did not work, in the words of the page, and when to try again. */
async function noteFailure(watch: Watch, err: any): Promise<void> {
  const known = err instanceof OsvError ? 'OSV did not answer. ServX tries again by itself.' : err.statusCode ? err.message : null;
  if (!known) console.error(`[Packages] ${watch.id} could not be checked:`, err.stack);
  else console.warn(`[Packages] ${watch.id} could not be checked:`, err.message);
  const lasting = [NOT_CONNECTED, 'NOT_FOUND', 'FORBIDDEN', 'GITHUB_APP_ACCESS'].includes(err.code);
  await must(
    watches()
      .update({ error: known ?? 'This could not be checked. ServX tries again by itself.', next_check: at(Date.now() + (lasting ? 60 : 15) * MINUTE) })
      .eq('id', watch.id)
      .eq('next_check', watch.next_check)
      .select('id')
  );
}

let cleaned = 0;

/** Checks every repository that is due. */
export async function checkWatches(): Promise<void> {
  const due = await must<Watch[]>(supabaseAdmin.rpc('claim_package_watches', { p_limit: PER_ROUND }));
  await mapWithConcurrency(due, AT_ONCE, (watch) =>
    checkWatch(watch)
      .catch((err) => noteFailure(watch, err))
      // Claimed for ten minutes; it comes around again by itself
      .catch((err) => console.error(`[Packages] ${watch.id} could not be stored:`, err.message))
  );
  if (Date.now() - cleaned > 60 * MINUTE) {
    cleaned = Date.now();
    await must(supabaseAdmin.from('package_findings').delete().lt('ended_at', at(Date.now() - KEEP_ENDED)));
  }
}

/** The last push of each repository, as one text by user: usually nothing changed since half a minute ago. */
const pushes = new Map<string, string>();

/** Auto-Medic lists the repositories all the time and hands the list on: what was pushed to since the last check is due now. */
export async function noticePushes(uid: string, repos: { full_name: string; pushed_at: string }[]): Promise<void> {
  const state = repos.map((repo) => `${repo.full_name} ${repo.pushed_at}`).sort().join('\n');
  if (pushes.get(uid) === state) return;
  try {
    const latest = new Map(repos.map((repo) => [repo.full_name.toLowerCase(), Date.parse(repo.pushed_at)]));
    const mine = await must<Pick<Watch, 'id' | 'repo' | 'pushed_at'>[]>(watches().select('id, repo, pushed_at').eq('user_id', uid));
    const due = mine.filter((watch) => watch.pushed_at && (latest.get(watch.repo.toLowerCase()) ?? 0) > Date.parse(watch.pushed_at)).map((watch) => watch.id);
    if (due.length) await must(watches().update({ next_check: at(Date.now()) }).in('id', due).select('id'));
    pushes.set(uid, state);
  } catch (err: any) {
    console.warn('[Packages] Pushes could not be noted:', err.message);
  }
}
