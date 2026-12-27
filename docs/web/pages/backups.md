# Backups

**Route:** `/backups` · **Files:** `apps/web/src/features/backups`

What happens on the server: [backups.md](../../features/backups.md). API: [domain-backups.md](../../api/domain-backups.md).

| Part | File | Shows |
|---|---|---|
| Planned backups | `index.tsx` | each database with its state, the last good backup, when the next one is made; back up now, pause, change, remove |
| Below each | `index.tsx` | the last backups with download, and the command that puts one back |
| Plan a backup | `index.tsx` | database, day, hour in the time zone of the browser, how many to keep |
| Storage | `StoragePanel.tsx` | connect a storage, what its key may not do, change the key, disconnect |
| Words | `words.ts` | states, sizes, schedules, the command to restore |

`/backups?plan=<id>` scrolls to one backup; alerts link there. The page asks again every minute, and every 2.5 seconds while a backup runs.
