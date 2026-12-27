import { alertUser } from '../alerts/deliver';
import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { request, toGithubError } from '../github/client';
import { withGithub } from '../github/token';
import { diagnose, tidy, type Diagnosis } from './diagnose';
import { redact } from './redact';
import { readGithubLog } from './githubLog';
import type { IncidentDetails, IncidentRow } from './incidents';

export interface Log {
  lines: string[];
  /** The step of the pipeline that failed. */
  step?: string;
  /** Why there is no log, and what the user can do about it. */
  note?: string;
  /** There will be no log later either. */
  final?: boolean;
}

const running = new Set<string>();

async function readLog(row: IncidentRow): Promise<Log> {
  const { source, runId, serviceId, repo } = row.metadata;
  if (!row.connection_id) return readGithubLog(row.user_id, repo!, runId!, row.metadata.url);
  // Loaded here: the hosting accounts report their failures to this folder
  const { getDeploymentLogs } = await import('../connections/service');
  try {
    return { lines: await getDeploymentLogs(row.user_id, source!, runId!, serviceId ?? '', row.connection_id) };
  } catch (err: any) {
    return { lines: [], note: err.message };
  }
}

const commitOf = (c: any) => ({
  sha: c.sha,
  message: redact(c.commit.message.split('\n')[0]).slice(0, 200),
  author: c.author?.login ?? c.commit.author?.name ?? 'unknown',
  date: c.commit.committer?.date ?? c.commit.author?.date,
  url: c.html_url,
});

/** The log names a file as the build machine saw it; the repository may keep it in a folder of its own. */
export function matchPath(named: string, paths: string[]): string | undefined {
  const parts = named.replace(/^(?:\.\.?\/)+/, '').split('/').filter(Boolean);
  for (let from = 0; from < parts.length; from++) {
    const tail = parts.slice(from).join('/');
    const found = paths.filter((path) => path === tail || path.endsWith(`/${tail}`));
    if (found.length === 1) return found[0];
    // Several files end like this one: a shorter end can only match more
    if (found.length > 1) return found.includes(tail) ? tail : undefined;
  }
  return undefined;
}

/** Which commit failed, whether it touched the broken file, and otherwise who touched it last. */
async function findCommit(uid: string, repo: string, sha: string, diagnosis: Diagnosis | null): Promise<Partial<IncidentDetails> & { fileUrl?: string; path?: string }> {
  return withGithub(uid, async (token) => {
    const { data } = await request(token, `/repos/${repo}/commits/${sha}`);
    const changed: string[] = (data.files ?? []).map((f: any) => f.filename);
    const commit: IncidentDetails['commit'] = commitOf(data);
    if (!diagnosis?.file) return { commit, changedFiles: changed.slice(0, 10) };

    let path = matchPath(diagnosis.file, changed);
    if (!path) {
      const tree = await request(token, `/repos/${repo}/git/trees/${sha}`, { recursive: 1 }).catch(() => null);
      path = matchPath(diagnosis.file, (tree?.data?.tree ?? []).filter((f: any) => f.type === 'blob').map((f: any) => f.path));
    }
    commit!.touchedFile = Boolean(path && changed.includes(path));
    const result: Partial<IncidentDetails> & { fileUrl?: string; path?: string } = { commit, changedFiles: changed.slice(0, 10), path };
    if (!path) return result;

    result.fileUrl = `https://github.com/${repo}/blob/${sha}/${path.split('/').map(encodeURIComponent).join('/')}${diagnosis.line ? `#L${diagnosis.line}` : ''}`;
    if (!commit!.touchedFile) {
      const last = await request(token, `/repos/${repo}/commits`, { path, sha, per_page: 1 }).catch(() => null);
      if (last?.data?.[0]) result.suspect = commitOf(last.data[0]);
    }
    return result;
  }).catch((err) => {
    const reason = toGithubError(err) as Error;
    console.warn(`[Auto-Medic] Commit ${sha.slice(0, 7)} of ${repo} could not be read:`, reason.message);
    return {};
  });
}

/** For a hosted service that stopped without a variable, the advice also says which other place has it. */
async function adviceFor(row: IncidentRow, found: Diagnosis): Promise<string> {
  const name = found.kind === 'missing-variable' && /^The environment variable (\S+) is not set/.exec(found.title)?.[1];
  const { source, serviceId, production, branch } = row.metadata;
  if (!name || !row.connection_id || !source || !serviceId) return found.fix;
  const { whereItIsSet } = await import('../hosting/settings');
  const answer = await whereItIsSet(row.user_id, { provider: source, connectionId: row.connection_id, serviceId }, production !== false, branch, name).catch((err) => {
    console.warn(`[Auto-Medic] ${row.id}: the variables could not be read:`, err.message);
    return null;
  });
  if (!answer) return found.fix;
  return answer.here ? answer.text : `${answer.text} ${found.fix}`;
}

/** Reads the log of a failure, finds the cause, the file and the commit, and stores the answer. */
export async function investigate(row: IncidentRow): Promise<void> {
  if (running.has(row.id)) return;
  running.add(row.id);
  const started = Date.now();
  try {
    const log = await readLog(row);
    const found = diagnose(log.lines);
    const { repo, sha } = row.metadata;
    const { path, fileUrl, ...context } = repo && sha ? await findCommit(row.user_id, repo, sha, found) : ({} as Awaited<ReturnType<typeof findCommit>>);

    const attempts = (row.metadata.attempts ?? 0) + 1;
    // A log can arrive after the failure does: without an answer, the next round reads it again
    const giveUp = Boolean(found) || log.final || attempts >= 3;
    const metadata: Partial<IncidentDetails> = {
      ...row.metadata,
      ...context,
      attempts,
      ...(giveUp && {
        diagnosis: {
          kind: found?.kind ?? (log.lines.length ? 'unknown' : 'no-log'),
          file: path ?? found?.file,
          line: found?.line,
          fileUrl,
          step: log.step,
          note: log.note,
          readInMs: Date.now() - started,
        },
      }),
    };

    const answer = found
      ? { error_message: found.title, error_stack: found.excerpt.join('\n').trim(), diagnosis: found.title, suggested_fix: await adviceFor(row, found) }
      : log.lines.length
        ? {
            error_stack: tidy(log.lines).filter(Boolean).slice(-25).join('\n'),
            diagnosis: 'The log names no cause Auto-Medic knows. Its last lines are shown here.',
            suggested_fix: 'Read the last lines of the log, and compare with the changed files of the commit.',
          }
        : { diagnosis: log.note ?? 'There is no log for this failure.', suggested_fix: 'Open the failed run to see its log.' };

    const { data: now } = await supabaseAdmin.from('incidents').select('status, metadata').eq('id', row.id).maybeSingle();
    if (!now) return; // removed meanwhile
    const { error } = await supabaseAdmin
      .from('incidents')
      .update({
        ...Object.fromEntries(Object.entries(answer).map(([column, text]) => [column, redact(text)])),
        // It may have been fixed or closed while the log was read
        metadata: { ...metadata, fixed: now.metadata?.fixed },
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id);
    if (error) throw error;
    // The cause is known now, so the user can be told
    if (giveUp) void alertUser(row.user_id);
    console.log(`[Auto-Medic] ${row.id}: ${metadata.diagnosis?.kind ?? 'no answer yet'} in ${Date.now() - started} ms`);
  } finally {
    running.delete(row.id);
  }
}
