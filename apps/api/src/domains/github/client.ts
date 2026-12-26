import axios from 'axios';

import { AppError, isAppError } from '@servx/errors';

const API = 'https://api.github.com';

/** Error code the page answers with "Connect GitHub". */
export const NOT_CONNECTED = 'GITHUB_NOT_CONNECTED';
export const notConnected = (message = 'GitHub is not connected.') => new AppError(message, 401, NOT_CONNECTED);

const githubError = (message: string, code = 'GITHUB_ERROR') => new AppError(message, 422, code);
export const LIMITED = 'GITHUB_LIMIT';

/** What GitHub refuses or fails to do is the answer to the user's request, not an incident on the ServX server. */
export function toGithubError(err: any): unknown {
  if (isAppError(err)) return err;
  if (!err?.isAxiosError) return err;
  const status: number | undefined = err.response?.status;
  const said = String(err.response?.data?.message ?? '');
  const headers = err.response?.headers ?? {};

  if (status === 401) return notConnected('GitHub ended this connection. Connect it again.');
  if (status === 429 || (status === 403 && (headers['x-ratelimit-remaining'] === '0' || headers['retry-after'] || /rate limit/i.test(said)))) {
    const seconds = Number(headers['retry-after']) || Number(headers['x-ratelimit-reset']) - Date.now() / 1000;
    const minutes = seconds > 0 ? Math.ceil(seconds / 60) : 1;
    return githubError(`GitHub is limiting requests for your account. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, LIMITED);
  }
  if (status === 403 && /not accessible by integration/i.test(said)) {
    return new AppError('The ServX app on GitHub is not allowed to read this.', 403, 'GITHUB_APP_ACCESS');
  }
  if (status === 403) return new AppError(`GitHub refused this: ${said || 'no reason given'}`, 403, 'FORBIDDEN');
  if (status === 404) return new AppError('GitHub could not find this, or your account cannot see it.', 404, 'NOT_FOUND');
  if (!status || status >= 500) return githubError('GitHub did not answer. Try again in a minute.');
  return githubError(`GitHub answered: ${said || `HTTP ${status}`}`);
}

type Params = Record<string, string | number | undefined>;

export function request(token: string, path: string, params?: Params) {
  return axios.request({
    url: `${API}${path}`,
    params,
    timeout: 10_000,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
}

/** The text of a file, by the id GitHub gives its content. */
export async function readBlob(token: string, repo: string, sha: string): Promise<string> {
  const { data } = await axios.request({
    url: `${API}/repos/${repo}/git/blobs/${sha}`,
    timeout: 30_000,
    responseType: 'text',
    transformResponse: (text) => text,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  return String(data);
}

/** GitHub answers some empty lists with "204 No Content" instead of []. */
const rowsOf = (data: any, key?: string): any[] => {
  const rows = key ? data?.[key] : data;
  return Array.isArray(rows) ? rows : [];
};

export const lastPage = (link: unknown): number => Number(/[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(String(link ?? ''))?.[1] ?? 1);

/** Reads a list to its end, or to `maxPages` pages of 100: `more` says that something was left out. */
export async function list(token: string, path: string, options: { params?: Params; key?: string; maxPages?: number } = {}) {
  const { params, key, maxPages = 10 } = options;
  const page = (n: number) => request(token, path, { ...params, per_page: 100, page: n });
  const first = await page(1);
  const last = lastPage(first.headers?.link);
  const rest = await Promise.all(Array.from({ length: Math.min(last, maxPages) - 1 }, (_, i) => page(i + 2)));
  return { rows: [first, ...rest].flatMap((res) => rowsOf(res.data, key)), more: last > maxPages };
}
