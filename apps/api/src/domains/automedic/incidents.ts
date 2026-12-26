import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { auditEmitter } from '../operations/auditEmitter';
import { redact } from './redact';
import { investigate } from './investigate';
import { alertUser } from '../alerts/deliver';

/** One deployment or pipeline run, from any source. */
export interface Run {
  id: string;
  /** What is deployed or run: "servx", "servx › Tests". */
  name: string;
  /** Runs of the same thing on the same branch. A later one that works ends the incident of an earlier one. */
  group: string;
  /** null: still running, canceled or unknown. */
  ok: boolean | null;
  at: number;
  error?: string | null;
  /** False for previews: their failure hurts no visitor. */
  production?: boolean;
  repo?: string | null;
  sha?: string | null;
  branch?: string | null;
  message?: string | null;
  url?: string | null;
  serviceId?: string;
  /** An earlier version was put online again. */
  rollback?: boolean;
}

/** What an incident remembers besides its columns. */
export interface IncidentDetails {
  source: string;
  runId: string;
  group: string;
  name: string;
  detectedAt: string;
  production?: boolean;
  repo?: string | null;
  sha?: string | null;
  branch?: string | null;
  url?: string | null;
  serviceId?: string;
  fixed?: { at: string; how: string; byUser?: boolean; sha?: string | null; url?: string | null };
  attempts?: number;
  diagnosis?: { kind: string; file?: string; line?: number; fileUrl?: string; step?: string; note?: string; readInMs: number };
  commit?: { sha: string; message: string; author: string; date: string; url: string; touchedFile?: boolean };
  /** The last change of the broken file, when the failing commit did not touch it. */
  suspect?: { sha: string; message: string; author: string; date: string; url: string };
  changedFiles?: string[];
}

export interface IncidentRow {
  id: string;
  user_id: string;
  connection_id: string | null;
  timestamp: string;
  status: string;
  metadata: Partial<IncidentDetails>;
  [column: string]: any;
}

interface Batch {
  uid: string;
  /** vercel, render, …, github */
  source: string;
  label: string;
  /** null for GitHub, which has one connection per user */
  connectionId: string | null;
  runs: Run[];
}

/** Kept per hosting account, and for GitHub as a whole. */
const KEEP = { account: 7, github: 30 };
const MAX_ATTEMPTS = 3;
const NEWS = 24 * 60 * 60 * 1000;

/** How an incident ended when what had failed works again, and was not only closed. */
export const WORKS_AGAIN = 'A later run worked.';
export const WENT_BACK = 'An earlier version was put online again.';

const table = () => supabaseAdmin.from('incidents');
const idOf = (owner: string, run: string) => `DEP-${owner}-${run}`;

const describe = (source: string, run: Run) => ({
  source, runId: run.id, group: run.group, name: run.name, production: run.production ?? true,
  repo: run.repo, sha: run.sha, branch: run.branch, url: run.url, serviceId: run.serviceId,
});

async function readIncidents(uid: string): Promise<IncidentRow[]> {
  const { data, error } = await table()
    .select('id, user_id, connection_id, timestamp, status, metadata')
    .eq('user_id', uid)
    .eq('method', 'DEPLOY')
    .order('timestamp', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

const closeIncident = (row: IncidentRow, fixed: IncidentDetails['fixed']) =>
  table()
    .update({ status: 'RESOLVED', updated_at: new Date().toISOString(), metadata: { ...row.metadata, fixed } })
    .eq('id', row.id)
    .eq('user_id', row.user_id);

const fixedBy = (runs: Run[], group: string, after: number): IncidentDetails['fixed'] => {
  const run = runs.filter((r) => r.ok && r.group === group && r.at > after).sort((a, b) => a.at - b.at)[0];
  return run && { at: new Date(run.at).toISOString(), how: run.rollback ? WENT_BACK : WORKS_AGAIN, sha: run.sha, url: run.url };
};

function tellOwner(uid: string, label: string, names: string[]) {
  const shown = [...new Set(names)].slice(0, 3).join(', ');
  auditEmitter.log(uid, 'incident', names.length === 1 ? `🚨 ${label} deployment failed: ${shown}` : `🚨 ${names.length} failed deployments on ${label}: ${shown}`);
}

/**
 * Stores new failures as incidents, tells the owner once about each, ends the ones a later run fixed,
 * and has every open one investigated. The pages, the poller and the webhooks all report here, so the
 * same run arrives many times. Returns how many open failures were new.
 */
export async function recordRuns({ uid, source, label, connectionId, runs }: Batch): Promise<number> {
  if (!runs.length) return 0;
  const owner = connectionId ?? uid;
  const known = await readIncidents(uid);
  const mine = known.filter((row) => row.connection_id === connectionId);
  const byId = new Map(known.map((row) => [row.id, row]));
  const keep = connectionId ? KEEP.account : KEEP.github;

  // Older failures than the ones kept would be stored, reported and removed again on every visit
  const oldest = mine.length >= keep ? Date.parse(mine[keep - 1].timestamp) : 0;
  const added = runs
    .filter((run) => run.ok === false && run.at > oldest && !byId.has(idOf(owner, run.id)))
    // GitHub also reports what a connected hosting account reports itself, with a log
    .filter((run) => connectionId || !known.some((row) => row.connection_id && row.id.endsWith(`-${run.id}`)))
    .sort((a, b) => b.at - a.at)
    .slice(0, keep);

  let news: Run[] = [];
  if (added.length) {
    const { data: stored, error } = await table()
      .upsert(
        added.map((run) => {
          const fixed = fixedBy(runs, run.group, run.at);
          const details: IncidentDetails = {
            ...describe(source, run),
            detectedAt: new Date().toISOString(),
            ...(fixed && { fixed }),
          };
          return {
            id: idOf(owner, run.id),
            timestamp: new Date(run.at).toISOString(),
            method: 'DEPLOY',
            path: `${source} - ${run.name}`,
            error_message: redact(`Deployment failed: ${run.error || 'no reason given'}`),
            error_stack: redact(run.message || ''),
            error_code: 500,
            diagnosis: 'Auto-Medic is reading the log.',
            suggested_fix: '',
            severity: run.production === false ? 'medium' : 'critical',
            cached: false,
            user_id: uid,
            connection_id: connectionId,
            status: fixed ? 'RESOLVED' : 'ACTIVE',
            metadata: details,
          };
        }),
        // A diagnosis made since then stays, and only the first of two servers tells the owner
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select('id, user_id, connection_id, timestamp, status, metadata');
    if (error) throw error;

    const rows: IncidentRow[] = stored ?? [];
    const twins = connectionId ? rows.map((row) => idOf(uid, row.metadata.runId!)).filter((id) => byId.has(id)) : [];
    if (twins.length) await table().delete().in('id', twins);
    news = rows
      // The first check of a repository finds old failures too. They are shown, but are no news.
      .filter((row) => row.status === 'ACTIVE' && Date.parse(row.timestamp) > Date.now() - NEWS && !twins.includes(idOf(uid, row.metadata.runId!)))
      .map((row) => added.find((run) => run.id === row.metadata.runId)!);

    const excess = [...rows, ...mine].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(keep);
    if (excess.length) await table().delete().in('id', excess.map((row) => row.id));
    if (news.length) tellOwner(uid, label, news.map((run) => run.name));
    mine.unshift(...rows);
  }

  const unread = (row: IncidentRow) => !row.metadata?.diagnosis && (row.metadata?.attempts ?? 0) < MAX_ATTEMPTS;
  const read = (row: IncidentRow) => {
    // Stored by a webhook, or before incidents had details: complete it from what is known now
    const run = runs.find((r) => idOf(owner, r.id) === row.id);
    const metadata = run && (run.sha || !row.metadata?.runId) ? { ...row.metadata, ...describe(source, run) } : row.metadata;
    void investigate({ ...row, metadata }).catch((err) => console.error(`[Auto-Medic] ${row.id} could not be investigated:`, err.message));
  };
  let ended = 0;
  for (const row of mine) {
    if (row.status === 'RESOLVED') continue;
    const run = runs.find((r) => idOf(owner, r.id) === row.id);
    const fixed = fixedBy(runs, run?.group ?? row.metadata?.group ?? '', Date.parse(row.timestamp));
    if (fixed) {
      await closeIncident(row, fixed);
      ended++;
    } else if (unread(row)) read(row);
  }
  if (ended) void alertUser(uid);
  // The history tells what was wrong too. One per round: open failures come first
  const past = mine.find((row) => row.status === 'RESOLVED' && row.metadata?.runId && unread(row));
  if (past) read(past);
  return news.length;
}

/** Open GitHub incidents, for the reader to ask whether their branch still exists. */
export async function openGithubIncidents(uid: string): Promise<IncidentRow[]> {
  return (await readIncidents(uid)).filter((row) => !row.connection_id && row.status !== 'RESOLVED' && row.metadata?.repo);
}

export const endIncident = async (row: IncidentRow, how: string, sha?: string, url?: string) => {
  const { error } = await closeIncident(row, { at: new Date().toISOString(), how, sha, url });
  if (error) throw error;
};

export async function listIncidents(uid: string, limit = 50): Promise<IncidentRow[]> {
  const { data, error } = await table().select('*').eq('user_id', uid).eq('method', 'DEPLOY').order('timestamp', { ascending: false }).limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function getIncident(uid: string, id: string): Promise<IncidentRow | null> {
  const { data, error } = await table().select('*').eq('user_id', uid).eq('method', 'DEPLOY').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/** The user closes or reopens an incident. */
export async function setIncidentStatus(row: IncidentRow, status: 'ACTIVE' | 'RESOLVED'): Promise<void> {
  const { fixed: _fixed, ...metadata } = row.metadata;
  const { error } = await table()
    .update({
      status,
      updated_at: new Date().toISOString(),
      metadata: status === 'RESOLVED' ? { ...metadata, fixed: { at: new Date().toISOString(), how: 'You closed it.', byUser: true } } : metadata,
    })
    .eq('id', row.id)
    .eq('user_id', row.user_id);
  if (error) throw error;
}
