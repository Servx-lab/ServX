import { useQuery } from '@tanstack/react-query';
import { readCache, useLocalCache } from '@/hooks/useLocalCache';
import type { RepoSummary } from '@servx/types';
import { getGitHubStatus, getRepoDetails, getRepos } from './api';

const MINUTE = 60_000;
/** A second try helps when the network failed, not when the server answered. */
const retry = (failures: number, error: unknown) => failures < 1 && !(error as { response?: unknown }).response;

/** `ready`: the sign-in has been handed to the server, which may bring a new GitHub token. */
export function useGitHubStatus(ready: boolean) {
  return useQuery({ queryKey: ['github', 'status'], queryFn: getGitHubStatus, enabled: ready, retry });
}

/** Shows the list of the last visit while the new one loads. */
export function useRepos(ready: boolean) {
  const { updateCache } = useLocalCache();
  return useQuery({
    queryKey: ['github', 'repos'],
    queryFn: async () => {
      const githubRepos = await getRepos();
      updateCache({ githubRepos });
      return githubRepos;
    },
    enabled: ready,
    retry,
    refetchInterval: MINUTE,
    placeholderData: () => {
      const known = readCache()?.githubRepos as RepoSummary[] | undefined;
      return known?.length ? known : undefined;
    },
  });
}

export function useRepoDetails(fullName: string | undefined) {
  return useQuery({
    queryKey: ['github', 'repo', fullName],
    queryFn: () => getRepoDetails(fullName!),
    enabled: !!fullName,
    retry,
    refetchInterval: 5 * MINUTE,
  });
}
