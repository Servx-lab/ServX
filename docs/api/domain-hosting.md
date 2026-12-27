# API domain: Hosting (`/api/hosting`)

**Router:** `apps/api/src/domains/hosting/router.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/hosting/failures/history` | requireAuth | The user's latest deployment failures across providers |
| GET | `/api/hosting/settings/places` | requireAuth | Every service of the user's own accounts whose variables can be compared: `{ places, unread }` |
| POST | `/api/hosting/settings/compare` | requireAuth | `{ left, right }`, each `{ provider, connectionId, serviceId, environment }`. Answers `SettingsComparison`: names and states, never a value |
| GET | `/api/hosting/:connectionId/versions?serviceId=` | requireAuth | The versions of a service that worked (`HostingVersions`) |
| POST | `/api/hosting/:connectionId/rollback` | requireAuth | `{ serviceId, versionId, name? }` puts a version online. Answers `{ ref }` |
| GET | `/api/hosting/:connectionId/rollback?serviceId=&versionId=&ref=` | requireAuth | How far it is: `{ state: running, done or failed, error? }` |

The last five work only on the user's own accounts (404 otherwise), not on those a team owner shares. 409 means that the version cannot be chosen or that another rollback is starting; 422 carries the provider's reason. More in [rollback.md](../features/rollback.md) and [settings-compare.md](../features/settings-compare.md).

Providers are connected with an API key through `POST /api/connections/hosting/:provider` — see [domain-connections.md](./domain-connections.md). There is no hosting OAuth flow.
