# GitHub token flow

Users never paste a GitHub token.

1. The user signs in with GitHub through Supabase. The session carries the token (`provider_token`) and a refresh token.
2. `AuthContext.tsx` hands both to `POST /api/auth/sync`, which checks them with GitHub and stores them encrypted (AES-256-CBC, `ENCRYPTION_KEY`) in `github_vault`.
3. The API reads them through `apps/api/src/domains/github/token.ts`, which refreshes them when due. Details: [features/github.md](../../features/github.md).

## Exposure service

It has no database access and asks the API:

```
GET /api/internal/github-token?userId=<supabase_uid>
Header: X-Service-Token: <SERVICE_AUTH_TOKEN>
```

The answer is `{ token, source }`, or 404 when GitHub is not connected.

## Installation tokens

`POST /api/security/installation-token` and `githubInstallationTokenStore.ts` store a token of a GitHub App installation, which `/api/security/vulnerabilities` and the internal route look for first. Nothing in the web app sends one today.

## Auto-Medic

It needs no GitHub token. It reads hosting logs and passes `owner`/`repo` on to the Exposure service.
