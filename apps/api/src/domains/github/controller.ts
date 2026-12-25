import type { NextFunction, Request, Response } from 'express';

import type { GithubStatus, RepoOverview, RepoSummary } from '@servx/types';
import { isAppError, ValidationError } from '@servx/errors';
import { cacheGet, cacheSet } from '../../core/services/redisCache';
import { canSeeRepo, getTeamGrant } from '../admin/service';
import { NOT_CONNECTED } from './client';
import { fetchCollaborators, fetchRepoDetails, fetchRepos, fetchStatus } from './service';
import { withGithub } from './token';

const TTL = { status: 60, repos: 60, details: 30 };

export function userGhCachePattern(uid: string) { return `gh:*:${uid}*`; }

async function cached<T>(req: Request, res: Response, key: string, ttl: number, read: () => Promise<T>): Promise<T> {
  const forced = req.query?.refresh === '1' || req.query?.refresh === 'true';
  const known = forced ? null : await cacheGet<T>(key);
  res.setHeader('X-Cache-Status', known ? 'HIT' : 'MISS');
  if (known) return known;
  const fresh = await read();
  await cacheSet(key, fresh, ttl);
  return fresh;
}

const handle = (answer: (req: Request, res: Response, uid: string) => Promise<unknown>) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.json(await answer(req, res, req.user!.uid));
    } catch (error) {
      next(error);
    }
  };

function repoOf(req: Request): { owner: string; repo: string } {
  const { owner, repo } = req.params as Record<string, string>;
  const valid = (name: string) => /^[\w.-]{1,100}$/.test(name) && !/^\.+$/.test(name);
  if (!valid(owner) || !valid(repo)) throw new ValidationError('This is not the name of a GitHub repository.');
  return { owner, repo };
}

const failedWith = (err: unknown, ...codes: string[]) => isAppError(err) && codes.includes(err.code);

export const getGitHubStatus = handle((req, res, uid) =>
  cached<GithubStatus>(req, res, `gh:status:${uid}`, TTL.status, () => withGithub(uid, fetchStatus)).catch((err) => {
    if (failedWith(err, NOT_CONNECTED)) return { connected: false } satisfies GithubStatus;
    throw err;
  })
);

const ownRepos = (req: Request, res: Response, uid: string) =>
  cached<RepoSummary[]>(req, res, `gh:repos:${uid}`, TTL.repos, () => withGithub(uid, fetchRepos));

/** The user's repositories; with `shared=1` also those a team owner shares with them. */
export const getRepos = handle(async (req, res, uid) => {
  const grant = req.query?.shared === '1' ? await getTeamGrant(uid) : null;
  if (!grant) return ownRepos(req, res, uid);

  const shared = await ownRepos(req, res, grant.ownerId).then(
    (repos) => repos.filter((repo) => canSeeRepo(grant.permissions, repo.full_name)).map((repo) => ({ ...repo, shared: true })),
    () => [] // the owner's connection is theirs to repair
  );
  const own = await ownRepos(req, res, uid).catch((err) => {
    if (shared.length && failedWith(err, NOT_CONNECTED)) return [];
    throw err;
  });
  const mine = new Set(own.map((repo) => repo.id));
  return [...own, ...shared.filter((repo) => !mine.has(repo.id))];
});

/** Fetches repo details from GitHub and refreshes the cache. */
export async function syncRepoDetails(uid: string, owner: string, repo: string): Promise<RepoOverview> {
  const result = await withGithub(uid, (token) => fetchRepoDetails(token, owner, repo));
  await cacheSet(`gh:details:${uid}:${owner}/${repo}`, result, TTL.details);
  return result;
}

export const getRepoDetails = handle(async (req, res, uid) => {
  const { owner, repo } = repoOf(req);
  const read = (user: string) => cached(req, res, `gh:details:${user}:${owner}/${repo}`, TTL.details, () => withGithub(user, (token) => fetchRepoDetails(token, owner, repo)));
  try {
    return await read(uid);
  } catch (err) {
    if (!failedWith(err, NOT_CONNECTED, 'NOT_FOUND')) throw err;
    const grant = await getTeamGrant(uid);
    if (!grant || !canSeeRepo(grant.permissions, `${owner}/${repo}`)) throw err;
    const result = await read(grant.ownerId);
    // Who else has access is for the owner
    return { ...result, details: { ...result.details, canSeeAccess: false } };
  }
});

/** Who can access a repository, straight from GitHub: never cached, because it is a security answer. */
export const getCollaborators = handle((req, _res, uid) => {
  const { owner, repo } = repoOf(req);
  return withGithub(uid, (token) => fetchCollaborators(token, owner, repo));
});
