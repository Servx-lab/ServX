# API domain: Maintenance switches (`/api/repositories`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/` | requireAuth | Own switches, and those the owner shared (`shared: true`) |
| POST | `/` | requireAuth | Create one. Body: `githubRepoId`. The name is read from GitHub |
| PATCH | `/:pin/maintenance` | requireAuth | Flip it. Body: `isMaintenance`. 409 before the app is connected |
| DELETE | `/:pin` | requireAuth | Remove it. Owner only, and only while it is off |
| GET | `/sdk/:pin/status` | public | `{ isMaintenance, known }`. `known: false` means that ServX has no such PIN. 5xx means "keep what you had" |

Details: [Global Operations](../features/global-operations.md).
