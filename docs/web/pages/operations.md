# Global Operations page

**Route:** `/operations` · **Code:** `apps/web/src/features/operations/`

What it does and why: [Global Operations](../../features/global-operations.md).

| File | Shows |
|---|---|
| `RepositoryControl.tsx` | The switch, its set-up steps, the sites that listen, removal |
| `RemoteTasks.tsx` | Backup, Redis, GitHub sync: choose, check, confirm, run |
| `AccessPreview.tsx` | For the owner: what a teammate can flip |
| `HelpCenter.tsx` | Short guide |
| `TargetSelect.tsx` | List with search |
| `switches.ts` | Small rules, with tests |

Switches come from the ServX database and are read every 15 seconds; repositories from GitHub are added to the list when GitHub answers.

The server also has routes for the DEFCON level, circuit breakers and an audit stream. No page uses them at the moment.
