# Packages

**Route:** `/packages` · **Files:** `apps/web/src/features/packages`

What happens on the server: [packages.md](../../features/packages.md). API: [domain-packages.md](../../api/domain-packages.md).

| Part | File | Shows |
|---|---|---|
| A repository | `index.tsx` | its packages with known holes, the version to go to, who brings them along; check now, remove |
| Below it | `index.tsx` | what is only used in development, what is hidden, which files could not be read |
| Watch a repository | `index.tsx` | what is sent to OSV, and the user's repositories at GitHub |
| Counting | `groups.ts` | one entry per package, the most serious first |

`/packages?repo=<id>` scrolls to one repository; alerts link there. The page asks again every minute, and every 2.5 seconds while a check runs.
