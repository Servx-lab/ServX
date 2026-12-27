# Hosting & Servers

Shows the services, deployments, logs and environment variables of the user's hosting accounts. The only thing it changes is the version that is online, when the user asks for it: see [rollback.md](./rollback.md). Maintenance mode lives in Global Operations.

## What each provider offers

| | Services | Deployments | Build log | Runtime log | Variables |
|---|---|---|---|---|---|
| Render | yes | latest 5 per service | yes | last 7 days | yes, with linked environment groups |
| Vercel | projects of every team the key can read | latest 30 per team | yes | no (needs a log drain) | yes, with those the team shares; sensitive ones by name only |
| Railway | one row per service and environment | latest 10 per project, first 20 projects | yes | latest deployment | yes; sealed ones by name only |
| DigitalOcean | apps and droplets | latest 5 per app | yes | apps, archived logs | no |
| Fly.io | apps | latest 5 releases | no | no | no (secrets cannot be read) |

Lists are read page by page, up to 500 services per account.

## How it works

- `apps/api/src/domains/hosting/providers/`: one file per provider behind the `HostingProvider` interface. A new provider is a file there, an entry in `HOSTING_PROVIDERS` (`packages/config`) and one in `providerConfigs.tsx`.
- Service states are translated to one small vocabulary (`live`, `deploying`, `failed`, `crashed`, `suspended`, `stopped`, …), deployment states to `READY`, `ERROR`, `BUILDING`, `QUEUED` and `CANCELED`. A failed deployment does not make a service `failed` while the version before it is still online.
- A key is stored only after the provider answered with it. Accounts are named after their owner unless the user gives a name; the same key cannot be added twice.
- [Auto-Medic](./auto-medic-monitoring.md) reads every account each minute, or each 5 minutes where the provider reports by itself. That fills the cache the page reads, stores new failures as incidents, and tells the owner once per failure. Vercel and Render webhooks report the same within seconds. At most 7 failures are kept per account.
- While something deploys the cache lasts 25 seconds. The open page asks every 30 seconds.
- What a provider refuses or fails to do becomes a 422 with a sentence for the user (`toHostingError`), never an incident on the ServX server.
- Team owners share whole accounts. Teammates see services and logs, not environment variables, and cannot roll back.

Two places can be compared: [settings-compare.md](./settings-compare.md).

## Checking the GraphQL queries

`queries` in `railway.ts` and `fly.ts` can be validated against the published schemas (Railway: introspection of `https://backboard.railway.com/graphql/v2`; Fly.io: `schema.graphql` in `superfly/fly-go`) with `validate` from the `graphql` package.
