# GitHub Integration Dashboard

**Route:** `/github`  
**Feature:** `apps/web/src/features/github/`

Lists the repositories of the connected account and shows one of them (`?repo=owner/name`). How it works: [features/github.md](../../features/github.md).

## API Surface

- `GET /api/github/status` — Validates active OAuth connection status.
- `GET /api/github/repos` — The user's repositories and those shared with them.
- `GET /api/github/repos/:owner/:repo/details` — Fetches granular repository metadata.
- `GET /api/github/repos/:owner/:repo/collaborators` — Lists who can access the repository. Changes are made on GitHub.

For backend implementation details, see [api/domain-github.md](../../api/domain-github.md).

## Authorization Requirements

Access to this route requires a valid **Supabase session** that possesses a cryptographically synced **GitHub OAuth token** stored in the backend vault (hydrated via `/api/auth/sync`).
