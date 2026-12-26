# Uptime

**Route:** `/uptime` · **Files:** `apps/web/src/features/uptime`

What happens on the server: [uptime.md](../../features/uptime.md). API: [domain-uptime.md](../../api/domain-uptime.md).

| Part | File | Shows |
|---|---|---|
| Addresses | `index.tsx` | state, what is wrong, answer time, certificate; switch, change, remove |
| Bars | `Strip.tsx` | 30 days and 24 hours. The bar under the pointer says its numbers in the line above |
| Watch an address | `index.tsx` | the form, and addresses ServX knows already |
| What happened | `index.tsx` | outages and certificate warnings; while an outage goes on, the button to [roll back](../../features/rollback.md) |
| Counting | `history.ts` | gaps, percentages and durations |

`/uptime?address=<id>` scrolls to one address; alerts link there. The page asks again every 15 seconds, and every 3 while a new address waits for its first check.
