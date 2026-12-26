import crypto from 'crypto';

import { readBlob, request } from '../github/client';
import { mapWithConcurrency } from '../exposure/discovery';
import { isLockfile, manifestsOf, readLockfile, type Package } from './lockfiles';

const MAX_FILES = 30;
const MAX_SIZE = 15 * 1024 * 1024;

/** What is stored about a lock file. */
export interface FileInfo {
  path: string;
  packages: number;
  /** Lines without an exact version. */
  unpinned?: number;
  /** Why it could not be read. */
  problem?: string;
}

export interface Repository {
  private: boolean;
  pushedAt: string;
  /** Changes when a lock file does. */
  signature: string;
  /** Only when they were read. */
  files?: (FileInfo & { list: Package[] })[];
}

const depth = (path: string) => path.split('/').length;

/** Finds the lock files on the default branch. Reads them unless they are the ones of `known`. */
export async function readRepository(token: string, repo: string, known?: string | null): Promise<Repository> {
  const { data: about } = await request(token, `/repos/${repo}`);
  const tree = await request(token, `/repos/${repo}/git/trees/${encodeURIComponent(about.default_branch)}`, { recursive: 1 }).then(
    ({ data }) => data,
    (err) => {
      if (err.response?.status === 409) return { tree: [] }; // nothing was pushed yet
      throw err;
    }
  );
  const blobs = new Map<string, { sha: string; size: number }>(tree.tree.filter((e: any) => e.type === 'blob').map((e: any) => [e.path, e]));
  const paths = [...blobs.keys()];
  const found = paths.filter(isLockfile).sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
  const chosen = found.slice(0, MAX_FILES);
  const manifests = new Map(chosen.map((path) => [path, manifestsOf(path, paths).slice(0, 100)]));

  const needed = [...new Set([...chosen, ...[...manifests.values()].flat()])];
  const signature = crypto.createHash('sha256').update(JSON.stringify([about.default_branch, ...needed.map((path) => [path, blobs.get(path)!.sha])])).digest('hex');
  const result: Repository = { private: about.private, pushedAt: about.pushed_at, signature };
  if (signature === known) return result;

  const read = (path: string) => readBlob(token, about.full_name, blobs.get(path)!.sha);
  // One after the other: a lock file can be several megabytes
  const files: Repository['files'] = [];
  for (const path of chosen) {
    if (blobs.get(path)!.size > MAX_SIZE) {
      files.push({ path, packages: 0, problem: 'It is too large.', list: [] });
      continue;
    }
    const [text, others] = await Promise.all([read(path), mapWithConcurrency(manifests.get(path)!, 6, async (p) => [p, await read(p)] as const)]);
    try {
      const { packages, unpinned } = readLockfile(path, text, Object.fromEntries(others));
      files.push({ path, packages: packages.length, ...(unpinned && { unpinned }), list: packages });
    } catch (err: any) {
      console.warn(`[Packages] A ${path.split('/').pop()} could not be read:`, err.message);
      files.push({ path, packages: 0, problem: err.message.startsWith('It ') ? err.message : 'It could not be understood.', list: [] });
    }
  }
  for (const path of found.slice(MAX_FILES)) files.push({ path, packages: 0, problem: `Only the first ${MAX_FILES} lock files are read.`, list: [] });
  if (tree.truncated) files.push({ path: '…', packages: 0, problem: 'The repository has more files than GitHub lists at once. Some lock files can be missing here.', list: [] });
  return { ...result, files };
}
