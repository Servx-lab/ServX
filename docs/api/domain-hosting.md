# API domain: Hosting (`/api/hosting`)

**Router:** `apps/api/src/domains/hosting/router.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/hosting/failures/history` | requireAuth | The user's latest deployment failures across providers |

Providers are connected with an API key through `POST /api/connections/hosting/:provider` — see [domain-connections.md](./domain-connections.md). There is no hosting OAuth flow.
