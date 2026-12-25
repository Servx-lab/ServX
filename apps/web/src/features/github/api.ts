import apiClient from '@/lib/apiClient';
import type { GithubStatus, RepoCollaborator, RepoOverview, RepoSummary } from '@servx/types';

export async function getGitHubStatus(): Promise<GithubStatus> {
  return (await apiClient.get('/github/status')).data;
}

/** The user's repositories and those a team owner shares with them. */
export async function getRepos(): Promise<RepoSummary[]> {
  return (await apiClient.get('/github/repos', { params: { shared: 1 }, skipAuthErrorLog: true })).data;
}

export async function getRepoDetails(fullName: string): Promise<RepoOverview> {
  return (await apiClient.get(`/github/repos/${fullName}/details`, { skipAuthErrorLog: true })).data;
}

export async function getCollaborators(fullName: string): Promise<RepoCollaborator[]> {
  return (await apiClient.get(`/github/repos/${fullName}/collaborators`)).data;
}

export async function disconnectGitHub(): Promise<void> {
  await apiClient.post('/auth/github/disconnect');
}

/** What the server said about a failed request, and whether connecting GitHub (again) solves it. */
export function githubProblem(error: unknown): { message: string; needsConnection: boolean } {
  const data = (error as { response?: { data?: { error?: string; message?: string } } } | null)?.response?.data;
  return {
    message: data?.message ?? 'ServX could not reach its server. Try again in a moment.',
    needsConnection: data?.error === 'GITHUB_NOT_CONNECTED',
  };
}
