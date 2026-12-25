# API domain: GitHub (`/api/github`)

**Router:** `apps/api/src/domains/github/router.ts`  
**Controller:** `domains/github/controller.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/github/status` | requireAuth | `{ connected, login, app: { installed, url } }` |
| GET | `/api/github/repos` | requireAuth | The user's repositories; with `?shared=1` also those a team owner shares |
| GET | `/api/github/repos/:owner/:repo/details` | requireAuth | Details, activity, commits, contributors, languages, deployments (`RepoOverview`) |
| GET | `/api/github/repos/:owner/:repo/collaborators` | requireAuth | List collaborators and their role, uncached |

`?refresh=1` skips the cache. Not connected is a 401 with the code `GITHUB_NOT_CONNECTED`. The token comes from `github_vault`: see [features/github.md](../features/github.md).
