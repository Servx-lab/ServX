# Auto-Medic

**Route:** `/auto-medic` · **File:** `apps/web/src/pages/AutoMedic.tsx`, parts in `apps/web/src/features/automedic`

Lists failed deployments and pipelines with their cause. What happens on the server: [auto-medic-monitoring.md](../../features/auto-medic-monitoring.md).

| Part | File | Shows |
|---|---|---|
| List | `IncidentList.tsx` | failures, newest first, open or fixed |
| Details | `IncidentDetail.tsx` | the cause, file and line, commit, the lines of the log, what to do. Buttons: read again, close, open again, [roll back](../../features/rollback.md) |
| Watched | `WatchPanel.tsx` | repositories and accounts, the last check, missing permissions, whether alerts are on, "Check now" |
| Message | `useFailureAlerts()` in `hooks.ts` | a short message on every page of the console when something new fails |

"Open again" is offered only for incidents the user closed: one that a later run fixed would be closed again at the next check.

The page is always in the menu. Without a connection it says what to connect.
