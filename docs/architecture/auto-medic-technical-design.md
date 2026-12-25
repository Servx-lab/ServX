# Auto-Medic: technical design

Code: `apps/api/src/domains/automedic`. What it does for the user: [auto-medic-monitoring.md](../features/auto-medic-monitoring.md). Every file, address and column: [implementation.md](../production-readiness/implementation.md#7-auto-medic).

## Parts

1. **Rounds** (`watcher.ts`). Start in `server.js` once the server listens, and do not need Redis. A round never overlaps with itself.
2. **Readers** (`githubWatch.ts`, `hostingWatch.ts`) turn what a provider says into `Run` objects: id, group, worked or not, time, commit.
3. **Reports** (`domains/webhooks`). The signature is checked, GitHub or the provider gets its answer, and then the account is read as in a round. A report never writes an incident by itself.
4. **`recordRuns`** (`incidents.ts`) is the only writer. It may get the same runs any number of times, from several places at once.
5. **`investigate`** reads the log and stores the answer. It never runs twice at once for the same incident.
6. **Messages.** `auditEmitter` sends an `incident` event to the owner's open pages. The page also asks by itself, so a missed event is no loss.

## Decisions

- **Rules, no AI.** See [research](../production-readiness/research.md#1-auto-medic-finding-failures-and-their-cause).
- **Asking every 30 seconds is affordable** because GitHub does not count answers that did not change (`ETag`, status 304). Only the fields that are needed are kept in memory.
- **Groups.** A run ends only incidents of its own group: the same workflow or service on the same branch. A preview without a known branch is compared with nothing.
- **The state of the rounds is in memory**, incidents are in the database. After a restart the first round reads everything again.
- **One server.** With several, all would check everyone. Incidents would still be stored once, because the id decides, but the requests at GitHub would multiply.

## Tenancy

Every query filters by `user_id`. Each user's repositories are read with that user's own connection, never with the rights of the app.
