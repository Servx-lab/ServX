import { list, request, toGithubError } from '../github/client';
import { withGithub } from '../github/token';
import type { Log } from './investigate';

const FAILED = ['failure', 'timed_out', 'startup_failure'];
/** Of a long log, the end: that is where it stopped. */
const MAX_LOG = 2_000_000;

/** The lines a step wrote, by the time in front of each. */
function linesOfStep(text: string, step?: { started_at?: string; completed_at?: string }): string[] {
  const lines = text.slice(-MAX_LOG).split('\n');
  const from = Date.parse(step?.started_at ?? '');
  const to = Date.parse(step?.completed_at ?? '');
  if (!from || !to) return lines;
  const inside = lines.filter((line) => {
    const at = Date.parse(line.replace(/^\uFEFF/, '').slice(0, 28));
    return !at || (at >= from && at < to + 1000);
  });
  return inside.length ? inside : lines;
}

/** `run` is "run-<id>-<attempt>" for a GitHub Actions run, else a deployment another company made. */
export async function readGithubLog(uid: string, repo: string, run: string, url?: string | null): Promise<Log> {
  const actions = /^run-(\d+)-(\d+)$/.exec(run);
  if (!actions) {
    const vercel = run.startsWith('dpl_');
    return {
      lines: [],
      final: true,
      note: vercel
        ? 'Vercel could not build this version. The log stays at Vercel: connect your Vercel account in Hosting & Servers, and Auto-Medic reads it for you.'
        : `The company that deployed this keeps the log${url ? ' at its own page' : ''}. Connect the account in Hosting & Servers, and Auto-Medic reads it for you.`,
    };
  }

  return withGithub(uid, async (token) => {
    const path = `/repos/${repo}/actions`;
    const { rows: jobs } = await list(token, `${path}/runs/${actions[1]}/attempts/${actions[2]}/jobs`, { key: 'jobs', maxPages: 2 });
    const job = jobs.filter((j) => FAILED.includes(j.conclusion)).sort((a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at))[0];
    if (!job) return { lines: [], final: true, note: 'GitHub could not start this run. Most often the workflow file has a mistake.' };
    const step = (job.steps ?? []).find((s: any) => FAILED.includes(s.conclusion));
    const name = [job.name, step?.name].filter(Boolean).join(' › ');

    try {
      const { data } = await request(token, `${path}/jobs/${job.id}/logs`);
      return { lines: linesOfStep(String(data), step), step: name };
    } catch (err: any) {
      if (err?.response?.status === 401) throw err;
      // Without the log there are still the notes that tools attach to lines of code
      const notes = await request(token, `/repos/${repo}/check-runs/${job.id}/annotations`, { per_page: 50 }).then((res) => res.data, () => []);
      const lines = notes
        .filter((n: any) => n.annotation_level === 'failure')
        .flatMap((n: any) => [`error: ${n.message}`, ...(n.path === '.github' ? [] : [`    at ${n.path}:${n.start_line}`])]);
      return { lines, step: name, note: `GitHub kept the log back: ${(toGithubError(err) as Error).message}` };
    }
  });
}
