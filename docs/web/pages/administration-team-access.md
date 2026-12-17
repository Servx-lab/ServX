# Administration — team and access

**Route:** `/admin`  
**Feature:** `apps/web/src/features/admin/`

Team roster: invite by email with role, revoke, and **granular access** panel (repos, deployment servers, databases) per user.

## UI components

| File | Role |
|------|------|
| `index.tsx` | Page shell, team table |
| `UserSearchInviteBar.tsx` | Debounced search, invite form |
| `GranularAccessPanel.tsx` | Per-resource toggles |
| `hooks.ts` | React Query hooks |
| `api.ts` | HTTP calls |
| `types.ts` | DTOs |

## APIs

- `GET /api/admin/me`, `GET /api/admin/list`, `GET /api/admin/permissions/:userId` — any team member
- `POST /api/admin/invite`, `DELETE /api/admin/revoke/:id`, `POST /api/admin/permissions/update`, `GET /api/admin/resources` — owner only; the page hides these controls from everyone else
- `GET /api/users/search?q=` — requires auth + admin or bootstrap — [api/domain-users.md](../../api/domain-users.md)

## Concept doc

[concepts/team-access-and-granular-permissions.md](../../concepts/team-access-and-granular-permissions.md)
