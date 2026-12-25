# API domain: Operations (`/api/operations`, `/api/tasks`)

**Router:** `apps/api/src/domains/operations/router.ts`, mounted at both paths.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/operations/tasks/assess` | requireAuth | What a task would do. Changes nothing |
| POST | `/api/tasks/execute` | requireAuth | Run a task. Body: `task`, `targetId`. A backup answers with `download` |
| GET | `/api/operations/backups?key=` | the key | Download a finished backup (15 minutes) |
| POST | `/api/operations/defcon` | requireAuth, owner | Set the DEFCON level; levels 1 and 3 block every other write |
| POST | `/api/operations/circuits/toggle` | requireAuth, owner | Open or close a circuit breaker |
| GET | `/api/operations/audit/stream` | requireAuth | SSE stream of the user's own audit events |

Details: [Global Operations](../features/global-operations.md).
