# Domain: Backups

**Route:** `/api/backups` · **Location:** `apps/api/src/domains/backups/` · **How it works:** [backups.md](../features/backups.md)

Every route needs a signed-in user and touches only that user's storages and backups. One of someone else answers 404.

| Method | Path | Body | Answer |
|---|---|---|---|
| `GET` | `/` | | `{ stores, plans, databases, limits }` |
| `POST` | `/stores` | `kind` (`s3`, `r2`, `b2`, `other`), `endpoint`, `region`, `bucket`, `accessKeyId`, `secretAccessKey` | `{ store }`. A small file is written first, to try the key |
| `PUT` | `/stores/:id/keys` | `accessKeyId`, `secretAccessKey` | `{ store }`. Tried first; when it does not work the old key stays |
| `DELETE` | `/stores/:id` | | `{ ok: true }`. Its backups are no longer made. The files stay |
| `POST` | `/plans` | `connectionId`, `storeId`, `every` (`day`, `week`), `weekday` (0 is Sunday), `hour`, `timeZone`, `keep` (1 to 365) | `{ plan }` |
| `PATCH` | `/plans/:id` | `paused`, `keep`, or `every` with `weekday`, `hour` and `timeZone` | `{ ok: true }` |
| `POST` | `/plans/:id/run` | | `{ ok: true }`. Starts at once, also when the plan is paused |
| `DELETE` | `/plans/:id` | | `{ ok: true }`. The files stay |
| `POST` | `/runs/:id/link` | | `{ url }`: an address at the storage itself that works for 5 minutes |

A store: `id`, `kind`, `name`, `endpoint`, `region`, `bucket`, `hint` (the end of the access key), `canRead`, `canRemove`. The keys are never sent back.

A plan: `id`, `connectionId`, `storeId`, the schedule, `keep`, `paused`, `nextAt`, `waiting`, `running`, `runs` (the newest first).

A run: `id`, `state` (`running`, `ok`, `failed`, `stopped`), `phase` (`copy`, `test`), `startedAt`, `endedAt`, `bytes`, `tables`, `rows`, `test` (`passed`, `broken`, `untested`), `note` (the reason, for people), `key` (the name of the file), `deleted`.
